import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Kessig",
  colors: [],
  types: ["plane"],
  subtypes: ["Innistrad"],
  text: "Prevent all combat damage that would be dealt by non-Werewolf creatures.\nWhenever chaos ensues, each creature you control gets +2/+2, gains trample, and becomes a Werewolf in addition to its other types until end of turn.",
  static: [
    {
      affects: { scope: "self" },
      replacement: {
        event: "would-deal-damage",
        combat: true,
        source: { type: "creature", notSubtypes: ["Werewolf"] },
        instead: { prevent: true },
      },
      text: "Prevent all combat damage that would be dealt by non-Werewolf creatures.",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "modify-pt-all", filter: { type: "creature", controlledBy: "you" }, power: 2, toughness: 2, duration: "end-of-turn" },
          { kind: "grant-keyword-all", filter: { type: "creature", controlledBy: "you" }, keyword: "trample", duration: "end-of-turn" },
          { kind: "become", filter: { type: "creature", controlledBy: "you" }, addSubtypes: ["Werewolf"], duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: "Whenever chaos ensues, each creature you control gets +2/+2, gains trample, and becomes a Werewolf in addition to its other types until end of turn.",
    },
  ],
});
