import { defineCard } from "../define.js";

// EDHREC rank 29222.

export default defineCard({
  name: "Paul Atreides, Ducal Heir",
  manaCost: "{1}{W}",
  colors: ["W"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Noble"],
  power: 1,
  toughness: 2,
  keywords: ["vigilance"],
  text: "Vigilance\nTraining (Whenever this creature attacks with another creature with greater power, put a +1/+1 counter on this creature.)\n{T}: Put a +1/+1 counter on each other creature you control. Activate only if Paul Atreides's power is 4 or greater.",
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [],
      effect: {
        kind: "add-counter-all",
        filter: { type: "creature", controlledBy: "you" },
        counter: "+1/+1",
        amount: 1,
        exceptSource: true,
      },
      condition: { kind: "source", filter: { power: { op: "gte", n: 4 } } },
      resolve: null,
      text: "{T}: Put a +1/+1 counter on each other creature you control. Activate only if Paul Atreides's power is 4 or greater.",
    },
  ],
  triggered: [
    {
      trigger: { on: "attacks", who: "self", withGreaterPower: true },
      targets: [],
      effect: { kind: "add-counter", target: "source", counter: "+1/+1", amount: 1, training: true },
      resolve: null,
      text: "Training",
    },
  ],
});
