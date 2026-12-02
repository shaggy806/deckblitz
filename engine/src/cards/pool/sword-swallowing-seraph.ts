import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

const ENTERS = "When this creature enters, you may put a name sticker on a nonland permanent you own.";
const COUNTER =
  "{1}{W}, {T}: Put a +1/+1 counter on another target creature with a name sticker on it. Activate only as a sorcery.";

export default defineCard({
  name: "Sword-Swallowing Seraph",
  manaCost: "{4}{W}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Angel", "Performer"],
  power: 4,
  toughness: 4,
  keywords: ["flying", "vigilance"],
  text: `Flying, vigilance\n${ENTERS}\n${COUNTER}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: putStickerOnPermanentYouOwn({ sticker: "name" }),
      text: ENTERS,
    },
  ],
  activated: [
    {
      cost: { mana: "{1}{W}", tap: true },
      sorcerySpeed: true,
      targets: [{ kind: "other", of: { kind: "permanent", filter: { type: "creature", hasSticker: "name" } } }],
      effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 },
      resolve: null,
      text: COUNTER,
    },
  ],
});
