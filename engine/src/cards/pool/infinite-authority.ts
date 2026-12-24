import { defineCard } from "../define.js";

// Legends (LEG). EDHREC rank 30788.
//
// Rulings:
//   The enchanted creature gets a +1/+1 counter for each creature that triggers the ability.
//   Moving the enchantment after the ability triggers will not affect which creatures are affected.
//
// Venom's shape (one ability, two trigger events, `sameAbilityAs`), each
// blocker or blocked creature with toughness 3 or less its own trigger. "The
// first creature" is the one enchanted as it triggered
// (`"attached-as-triggered"`), which each delayed ability keeps from the one
// that set it up (`DelayedTrigger.attachedHost`), wherever the Aura is by
// then. The end step's intervening "if" is whether the end-of-combat ability
// destroyed that creature: the second delayed ability is set up as the first
// resolves, only if it did (`this-way`), and once destroyed it stays so — the
// same end step either way. A creature regenerated wasn't destroyed (701.19a).

const TEXT =
  "Whenever enchanted creature blocks or becomes blocked by a creature with toughness 3 or less, destroy the other creature at end of combat. At the beginning of the next end step, if that creature was destroyed this way, put a +1/+1 counter on the first creature.";
const SMALL = { toughness: { op: "lte", n: 3 } } as const;
const DESTROY = {
  kind: "delayed-trigger",
  at: { step: "end-combat" },
  effect: {
    kind: "sequence",
    effects: [
      { kind: "destroy", target: "trigger-object" },
      {
        kind: "conditional",
        condition: { kind: "this-way", what: "destroyed", filter: { type: "creature" } },
        then: {
          kind: "delayed-trigger",
          at: { step: "end" },
          effect: { kind: "add-counter", target: "attached-as-triggered", counter: "+1/+1", amount: 1 },
          text: "If that creature was destroyed this way, put a +1/+1 counter on the first creature.",
        },
      },
    ],
  },
  text: "Destroy the other creature.",
} as const;

export default defineCard({
  name: "Infinite Authority",
  manaCost: "{W}{W}{W}",
  colors: ["W"],
  types: ["enchantment"],
  subtypes: ["Aura"],
  text: `Enchant creature\n${TEXT}`,
  targets: ["creature"],
  triggered: [
    {
      trigger: { on: "blocks", who: "attached", object: "blocked" },
      whileCondition: { kind: "trigger-object", filter: SMALL },
      targets: [],
      effect: DESTROY,
      resolve: null,
      text: TEXT,
    },
    {
      trigger: { on: "blocked-by", who: "attached", blocker: SMALL },
      sameAbilityAs: 0,
      targets: [],
      effect: DESTROY,
      resolve: null,
      text: TEXT,
    },
  ],
});
