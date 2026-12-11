import { defineCard } from "../define.js";

// EDHREC rank 26341. The defending player chooses, land by land, which mana
// ability to activate and its colour (rule 605.3a, as Drain Power's); "the
// amount of mana that player lost this way" is X to the delayed {C}, which
// keeps it (none, where the loss was replaced).

const TEXT =
  "Whenever this creature attacks and isn't blocked, you may have defending player activate a mana ability of each land they control and lose all unspent mana. If you do, this creature assigns no combat damage this turn and at the beginning of your next main phase this turn, you add an amount of {C} equal to the amount of mana that player lost this way.";

export default defineCard({
  name: "Pygmy Hippo",
  manaCost: "{G}{U}",
  colors: ["G", "U"],
  types: ["creature"],
  subtypes: ["Hippo"],
  power: 2,
  toughness: 2,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "attacks-unblocked", who: "self" },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Have defending player tap their lands for mana and lose it, for {C} that much in your next main phase?",
        effect: {
          kind: "sequence",
          effects: [
            { kind: "activate-mana-of-each-land", who: { defendingPlayerOf: "source" } },
            {
              kind: "lose-unspent-mana",
              who: { defendingPlayerOf: "source" },
              then: {
                kind: "sequence",
                effects: [
                  { kind: "assigns-no-combat-damage", target: "source" },
                  {
                    kind: "delayed-trigger",
                    at: { step: "main", whose: "you" },
                    effect: { kind: "add-mana", mana: "C", amount: "x" },
                    text: "Add {C} equal to the mana lost.",
                  },
                ],
              },
            },
          ],
        },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
