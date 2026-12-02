import { defineCard } from "../define.js";

export default defineCard({
  name: "A Good Day to Pie",
  manaCost: "{1}{W}",
  colors: ["W"],
  types: ["instant"],
  text: "Tap up to two target creatures.\nWhenever you put a name sticker on a creature, you may return this card from your graveyard to your hand.",
  targets: [{ kind: "optional", of: "creature" }, { kind: "optional", of: { kind: "other", of: "creature", than: { slot: 0 } } }],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "tap", target: 0 },
      { kind: "tap", target: 1 },
    ],
  },
  triggered: [
    {
      fromGraveyard: true,
      trigger: { on: "event", event: "puts-name-sticker", by: "you", filter: { type: "creature" } },
      targets: [],
      resolve: null,
      effect: {
        kind: "may",
        prompt: "Return A Good Day to Pie from your graveyard to your hand?",
        effect: { kind: "return-to-hand", target: "source", from: "graveyard" },
      },
      text: "Whenever you put a name sticker on a creature, you may return this card from your graveyard to your hand.",
    },
  ],
});
