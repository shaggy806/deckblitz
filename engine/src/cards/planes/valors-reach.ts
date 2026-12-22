import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. A player's team is that player alone where nobody has a teammate (Two-Headed
// Giant isn't played here), so "your team" reads as you: the planar
// controller (rule 901.6). Only declared attackers count (508.3a). "If it's a
// main phase" is whoever's main phase it is.

const ATTACK_TEXT =
  "Whenever your team attacks with exactly two creatures, those creatures gain double strike until end of turn.";
const CHAOS_TEXT =
  "Whenever chaos ensues, untap up to two target creatures your team controls. If it's a main phase, there is an additional combat phase after this phase, followed by an additional main phase.";

export default defineCard({
  name: "Valor's Reach",
  colors: [],
  types: ["plane"],
  subtypes: ["Kylem"],
  text: `${ATTACK_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "attack-with", who: "you", exactly: 2 },
      targets: [],
      effect: { kind: "grant-keyword-all", filter: { inSet: "trigger-batch" }, keyword: "double-strike", duration: "end-of-turn" },
      resolve: null,
      text: ATTACK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [
        { kind: "optional", of: "creature-you-control" },
        { kind: "optional", of: { kind: "other", of: "creature-you-control", than: { slots: [0] } } },
      ],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "sequence",
            simultaneous: true,
            effects: [
              { kind: "untap", target: 0 },
              { kind: "untap", target: 1 },
            ],
          },
          {
            kind: "conditional",
            condition: { kind: "turn-structure", steps: ["precombat-main", "postcombat-main"] },
            then: { kind: "additional-combat", afterThisPhase: true, withMain: true },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
