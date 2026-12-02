import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

export default defineCard({
  name: "Proficient Pyrodancer",
  manaCost: "{2}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Human", "Performer"],
  power: 2,
  toughness: 3,
  text: "When this creature enters, you may put an art sticker on a nonland permanent you own.\n{2}{R}: Another target creature with an art sticker on it gets +2/+0 and gains menace until end of turn.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: putStickerOnPermanentYouOwn({ sticker: "art" }),
      text: "When this creature enters, you may put an art sticker on a nonland permanent you own.",
    },
  ],
  activated: [
    {
      cost: { mana: "{2}{R}", tap: false },
      targets: [{ kind: "other", of: { kind: "permanent", filter: { type: "creature", hasSticker: "art" } } }],
      resolve: null,
      effect: {
        kind: "sequence",
        effects: [
          { kind: "modify-pt", target: 0, power: 2, toughness: 0, duration: "end-of-turn" },
          { kind: "grant-keyword", target: 0, keyword: "menace", duration: "end-of-turn" },
        ],
      },
      text: "{2}{R}: Another target creature with an art sticker on it gets +2/+0 and gains menace until end of turn.",
    },
  ],
});
