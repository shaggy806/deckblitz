import { defineCard } from "../define.js";
import type { TargetSpec } from "../../target.js";

// EDHREC rank 23650.

const lesserPowerOf = (seat: 1 | 2 | 3): TargetSpec => ({
  kind: "optional",
  of: {
    kind: "permanent",
    whose: { seat },
    filter: { type: "creature", power: { op: "lt", n: { amount: { powerOf: "source" } } } },
  },
});

export default defineCard({
  name: "Reverend Mother Jessica",
  manaCost: "{2}{U}",
  colors: ["U"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Noble", "Advisor"],
  power: 2,
  toughness: 2,
  text: "Prowess, prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn twice.)\nWhenever Reverend Mother Jessica attacks, for each opponent, tap up to one target creature that player controls with lesser power and goad it. (Until your next turn, that creature attacks each combat if able and attacks a player other than you if able.)",
  triggered: [
    {
      trigger: { on: "cast-spell", who: "you", noncreatureOnly: true },
      targets: [],
      effect: { kind: "modify-pt", target: "source", power: 1, toughness: 1, duration: "end-of-turn" },
      resolve: null,
      text: "Prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn.)",
    },
    {
      trigger: { on: "cast-spell", who: "you", noncreatureOnly: true },
      targets: [],
      effect: { kind: "modify-pt", target: "source", power: 1, toughness: 1, duration: "end-of-turn" },
      resolve: null,
      text: "Prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn.)",
    },
    {
      trigger: { on: "attacks", who: "self" },
      // One slot for each opponent, "with lesser power" than Jessica as each
      // target is chosen and again as the ability resolves (rule 608.2b).
      targets: [lesserPowerOf(1), lesserPowerOf(2), lesserPowerOf(3)],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "tap", target: 0 },
          { kind: "goad", target: 0 },
          { kind: "tap", target: 1 },
          { kind: "goad", target: 1 },
          { kind: "tap", target: 2 },
          { kind: "goad", target: 2 },
        ],
      },
      resolve: null,
      text: "Whenever Reverend Mother Jessica attacks, for each opponent, tap up to one target creature that player controls with lesser power and goad it.",
    },
  ],
});
