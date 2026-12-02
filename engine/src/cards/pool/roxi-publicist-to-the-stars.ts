import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

const POWER =
  "Roxi's power is equal to the number of permanents you control with an art sticker plus the number of cards in your graveyard with an art sticker.";
const ENTERS = "When Roxi enters, distribute up to two art stickers among one or two nonland permanents you own.";

// "Distribute up to two among one or two": an art sticker put, then another,
// each on a nonland permanent you own (the same one or another) — the same
// outcomes, each sticker its own put (rule 123.3).
const oneArtSticker = putStickerOnPermanentYouOwn({
  sticker: "art",
  prompt: "You may put an art sticker on a nonland permanent you own",
});

export default defineCard({
  name: "Roxi, Publicist to the Stars",
  manaCost: "{2}{U}{R}",
  colors: ["U", "R"],
  types: ["creature"],
  supertypes: ["legendary"],
  subtypes: ["Human", "Employee"],
  power: 0,
  toughness: 4,
  keywords: ["flying"],
  text: `Flying\n${POWER}\n${ENTERS}`,
  static: [
    {
      affects: { scope: "self" },
      // A sticker stays on a card in a graveyard (rule 123.5).
      setBasePtFromCount: {
        countOf: {
          sum: [
            { countOf: { controlledBy: "you", hasSticker: "art" } },
            { countInGraveyard: { ownedBy: "you", hasSticker: "art" } },
          ],
        },
        plusPower: 0,
        plusToughness: 0,
        only: "power",
      },
      text: POWER,
    },
  ],
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: { kind: "sequence", effects: [oneArtSticker, oneArtSticker] },
      text: ENTERS,
    },
  ],
});
