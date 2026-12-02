import { defineCard } from "../define.js";

export default defineCard({
  name: "Unlawful Entry",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["instant"],
  text: "Target creature gets +1/+0 and gains flying until end of turn.\nWhenever you put an art sticker on a creature, you may return this card from your graveyard to your hand.",
  targets: ["creature"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "modify-pt", target: 0, power: 1, toughness: 0, duration: "end-of-turn" },
      { kind: "grant-keyword", target: 0, keyword: "flying", duration: "end-of-turn" },
    ],
  },
  triggered: [
    {
      fromGraveyard: true,
      trigger: { on: "event", event: "puts-art-sticker", by: "you", filter: { type: "creature" } },
      targets: [],
      resolve: null,
      effect: {
        kind: "may",
        prompt: "Return Unlawful Entry from your graveyard to your hand?",
        effect: { kind: "return-to-hand", target: "source", from: "graveyard" },
      },
      text: "Whenever you put an art sticker on a creature, you may return this card from your graveyard to your hand.",
    },
  ],
});
