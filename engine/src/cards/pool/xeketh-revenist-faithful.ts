import { defineCard } from "../define.js";
import { SEA_MONSTER_SUBTYPES } from "../helpers.js";

// EDHREC rank 30777.

export default defineCard({
  name: "Xeketh, Revenist Faithful",
  manaCost: "{1}{B}{G}{U}",
  colors: ["U", "B", "G"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Squid", "Warlock"],
  power: 3,
  toughness: 3,
  text: "Each sea monster spell you cast has emerge. The emerge cost is equal to its mana cost. (You may cast a Kraken, Leviathan, Octopus, Serpent, or Whale spell by sacrificing a creature and paying the emerge cost reduced by that creature's mana value.)\nWhenever a creature you control enters, if it emerged, draw two cards, then discard a card.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "creature" } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [{ kind: "draw", amount: 2 }, { kind: "discard", target: "you", amount: 1 }],
      },
      // "If it emerged": cast for its emerge cost (rule 702.119a), asked as it
      // triggers and again as it resolves (rule 603.4).
      condition: { kind: "trigger-object", filter: { castVia: "emerge" } },
      resolve: null,
      text: "Whenever a creature you control enters, if it emerged, draw two cards, then discard a card.",
    },
  ],
  static: [
    {
      affects: { scope: "self" },
      grantsToSpells: {
        filter: { subtypes: SEA_MONSTER_SUBTYPES },
        keywordValues: [{ keyword: "emerge", cost: "mana-cost" }],
      },
      text: "Each sea monster spell you cast has emerge. The emerge cost is equal to its mana cost. (You may cast a Kraken, Leviathan, Octopus, Serpent, or Whale spell by sacrificing a creature and paying the emerge cost reduced by that creature's mana value.)",
    },
  ],
});
