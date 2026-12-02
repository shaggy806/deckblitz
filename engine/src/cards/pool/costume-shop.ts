import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn, visit } from "../helpers.js";

// An Attraction (rule 717): it starts in its owner's Attraction deck, and goes
// to their junkyard rather than a graveyard, hand or library (717.6).

const VISIT = "You may put a sticker on a nonland permanent you own.";

export default defineCard({
  name: "Costume Shop",
  types: ["artifact"],
  subtypes: ["Attraction"],
  text: `Visit — ${VISIT}`,
  attractionLights: [
    { collector: "206a", lights: [2, 3, 6] },
    { collector: "206b", lights: [2, 4, 6] },
    { collector: "206c", lights: [2, 5, 6] },
    { collector: "206d", lights: [3, 4, 6] },
    { collector: "206e", lights: [3, 5, 6] },
    { collector: "206f", lights: [4, 5, 6] },
  ],
  triggered: [visit(putStickerOnPermanentYouOwn(), VISIT)],
});
