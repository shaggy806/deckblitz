import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Myriad's shape (one "you may" for each opponent but the one attacked,
// naming them), but only for a creature attacking a player (rule 508.3a), and
// the tokens attack that opponent alone and stay until the next end step.
// They were never declared as attackers (508.4), so none of them triggers it.
// The chaos ability's creatures are chosen and sacrificed as it resolves
// (Last-Ditch Effort), after its target is chosen.

const ATTACK_TEXT =
  "Whenever a creature you control attacks a player, for each other opponent, you may create a token that's a copy of that creature, tapped and attacking that opponent. Exile those tokens at the beginning of the next end step.";
const CHAOS_TEXT =
  "Whenever chaos ensues, you may sacrifice any number of creatures. If you do, Kharasha Foothills deals that much damage to target creature.";

export default defineCard({
  name: "Kharasha Foothills",
  colors: [],
  types: ["plane"],
  subtypes: ["Mongseng"],
  text: `${ATTACK_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "attacks", who: "you-control", defender: "player" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-other-opponent",
        effect: {
          kind: "may",
          prompt: "Create a token copy of the attacking creature, attacking this player?",
          aboutThatPlayer: true,
          effect: {
            kind: "create-token-copy",
            of: "trigger-object",
            count: 1,
            tapped: true,
            attacking: { player: "that-player" },
            exileAtEndStep: true,
          },
        },
      },
      resolve: null,
      text: ATTACK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "choose-permanents",
            filter: { type: "creature", controlledBy: "you" },
            min: 0,
            upTo: { countOf: { type: "creature", controlledBy: "you" } },
            then: { kind: "sacrifice-target", target: 0 },
            prompt: "Sacrifice any number of creatures",
          },
          { kind: "damage", amount: { thisWay: "sacrificed" }, target: 0 },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
