import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

const ENTERS = "When this creature enters, you may put a name sticker on a nonland permanent you own.";
const FLY = "{2}{U}: Another target creature with a name sticker on it gains flying until end of turn.";

export default defineCard({
  name: "Baaallerina",
  manaCost: "{3}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Sheep", "Performer"],
  power: 3,
  toughness: 3,
  keywords: ["flying"],
  text: `Flying\n${ENTERS}\n${FLY}`,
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
      cost: { mana: "{2}{U}", tap: false },
      targets: [{ kind: "other", of: { kind: "permanent", filter: { type: "creature", hasSticker: "name" } } }],
      effect: { kind: "grant-keyword", target: 0, keyword: "flying", duration: "end-of-turn" },
      resolve: null,
      text: FLY,
    },
  ],
});
