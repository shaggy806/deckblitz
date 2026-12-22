import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Two targets (rule 115.3), chosen together: yours that dealt a player
// combat damage in this combat phase (506.1), and one of that player's
// (`controllerDamagedThisCombat`). Asked again as it resolves (608.2b), and
// with either illegal then nothing is exchanged (701.12a). A creature you own
// that you control already is a legal target for the chaos ability.

const EXCHANGE_TEXT =
  "At end of combat, you may exchange control of target creature you control that dealt combat damage to a player this combat and target creature that player controls.";
const CHAOS_TEXT = "Whenever chaos ensues, gain control of target creature you own.";

export default defineCard({
  name: "Glen Elendra",
  colors: [],
  types: ["plane"],
  subtypes: ["Lorwyn"],
  text: `${EXCHANGE_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end-combat", who: "any" },
      targets: [
        {
          kind: "permanent",
          whose: "you",
          filter: { type: "creature", journaled: { what: "dealt-combat-damage-to-player", thisCombat: true } },
        },
        {
          kind: "other",
          of: "creature",
          than: { slot: 0 },
          controllerDamagedThisCombat: true,
          sameObjectAllowed: true,
        },
      ],
      effect: {
        kind: "may",
        prompt: "Exchange control of the two target creatures?",
        effect: { kind: "exchange-control", objects: [0, 1] },
      },
      resolve: null,
      text: EXCHANGE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "permanent", filter: { type: "creature", ownedBy: "you" } }],
      effect: { kind: "gain-control", target: 0, untilEndOfTurn: false },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
