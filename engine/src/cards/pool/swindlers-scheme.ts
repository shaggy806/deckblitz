import { defineCard } from "../define.js";

// Revealing is chosen before anyone sees the card (the ruling): a `may` around
// `reveal-top`. "Shares a card type with that spell" reads the spell on the
// stack, or as it last was there (608.2h). The counter and the cast are both
// done when the types match: a spell that can't be countered stays, and its
// caster may still cast the revealed card — from the top of your library,
// controlling the spell while you own the card (rule 108.3), the cast during
// this resolution (608.2g).

const TEXT =
  "Whenever an opponent casts a spell from their hand, you may reveal the top card of your library. If it shares a card type with that spell, counter that spell and that opponent may cast the revealed card without paying its mana cost.";

export default defineCard({
  name: "Swindler's Scheme",
  manaCost: "{2}{U}",
  colors: ["U"],
  types: ["enchantment"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "opponent", from: "hand" },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Reveal the top card of your library?",
        effect: {
          kind: "reveal-top",
          then: {
            kind: "conditional",
            condition: { kind: "target", index: 0, filter: { sharesCardTypeWith: "trigger-object" } },
            then: {
              kind: "sequence",
              effects: [
                { kind: "counter", target: "trigger-object" },
                { kind: "cast-now", target: 0, free: true, by: "trigger-controller" },
              ],
            },
          },
        },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
