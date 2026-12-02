import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

export default defineCard({
  name: "Tusk and Whiskers",
  manaCost: "{3}{G}{W}",
  colors: ["G", "W"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Elephant", "Mouse", "Performer"],
  power: 4,
  toughness: 4,
  text: "Whenever you put an ability sticker on a creature, put a +1/+1 counter on that creature.\n{2}{G}{W}, {T}: You get {TK}. You may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "event", event: "puts-ability-sticker", by: "you", filter: { type: "creature" } },
      targets: [],
      resolve: null,
      effect: { kind: "add-counter", target: "trigger-recipient", counter: "+1/+1", amount: 1 },
      text: "Whenever you put an ability sticker on a creature, put a +1/+1 counter on that creature.",
    },
  ],
  activated: [
    {
      cost: { mana: "{2}{G}{W}", tap: true },
      targets: [],
      resolve: null,
      effect: {
        kind: "sequence",
        effects: [{ kind: "add-player-counters", counter: "ticket", amount: 1 }, putStickerOnPermanentYouOwn()],
      },
      text: "{2}{G}{W}, {T}: You get {TK}. You may put a sticker on a nonland permanent you own.",
    },
  ],
});
