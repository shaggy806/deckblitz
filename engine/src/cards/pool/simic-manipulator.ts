import { defineCard } from "../define.js";
import { evolve } from "../helpers.js";

export default defineCard({
  name: "Simic Manipulator",
  manaCost: "{1}{U}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Mutant", "Wizard"],
  power: 0,
  toughness: 1,
  text: "Evolve (Whenever a creature you control enters, if that creature has greater power or toughness than this creature, put a +1/+1 counter on this creature.)\n{T}, Remove one or more +1/+1 counters from this creature: Gain control of target creature with power less than or equal to the number of +1/+1 counters removed this way.",
  triggered: [evolve()],
  activated: [
    {
      cost: { mana: null, tap: true, removeCounter: { kind: "+1/+1", count: "x" } },
      minX: 1,
      targets: [{ kind: "permanent", filter: { type: "creature", power: { op: "lte", n: "x" } } }],
      effect: { kind: "gain-control", target: 0, untilEndOfTurn: false },
      resolve: null,
      text: "{T}, Remove one or more +1/+1 counters from this creature: Gain control of target creature with power less than or equal to the number of +1/+1 counters removed this way.",
    },
  ],
});
