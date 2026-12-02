import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

const ENTERS =
  "When Ambassador Blorpityblorpboop enters, you get {TK}{TK}{TK}, then you may put a sticker on a nonland permanent you own.";
// Only power and toughness stickers have a power and toughness (rule 123.8a),
// so the totals read those alone; the new base values last indefinitely
// (no duration printed), each later combat able to set them again.
const COMBAT =
  "At the beginning of each combat, you may have Ambassador Blorpityblorpboop's base power become equal to the total power of all stickers on permanents you control and its base toughness become equal to those stickers' total toughness.";

export default defineCard({
  name: "Ambassador Blorpityblorpboop",
  manaCost: "{3}{G}{U}",
  colors: ["G", "U"],
  types: ["creature"],
  supertypes: ["legendary"],
  subtypes: ["Alien", "Advisor", "Guest"],
  power: 3,
  toughness: 3,
  text: `${ENTERS}\n${COMBAT}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(3),
      text: ENTERS,
    },
    {
      trigger: { on: "step-begins", step: "begin-combat", who: "any" },
      targets: [],
      resolve: null,
      effect: {
        kind: "may",
        prompt: "Have Ambassador Blorpityblorpboop's base power and toughness become your stickers' totals?",
        effect: {
          kind: "become",
          target: "source",
          power: { stickerPtTotal: "power" },
          toughness: { stickerPtTotal: "toughness" },
          duration: "permanent",
        },
      },
      text: COMBAT,
    },
  ],
});
