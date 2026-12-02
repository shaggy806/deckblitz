import { defineCard } from "../define.js";

const ENTERS =
  "When this Aura enters, you may put a name sticker on it. When you do, enchanted creature fights up to one target creature you don't control.";
const TOUGH = "Enchanted creature gets +0/+2 for each name sticker on this Aura with eight or more letters.";

export default defineCard({
  name: "Fight the _____ Fight",
  manaCost: "{1}{G}",
  colors: ["G"],
  types: ["enchantment"],
  subtypes: ["Aura"],
  text: `Enchant creature you control\n${ENTERS}\n${TOUGH}`,
  targets: ["creature-you-control"],
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: {
        kind: "put-sticker",
        sticker: "name",
        optional: true,
        then: {
          kind: "reflexive-trigger",
          targets: [{ kind: "optional", of: "creature-an-opponent-controls" }],
          effect: { kind: "fight", a: "attached", b: 0 },
          text: "Enchanted creature fights up to one target creature you don't control.",
        },
      },
      text: ENTERS,
    },
  ],
  static: [
    {
      affects: { scope: "attached" },
      grantPtPerCount: { stickersOnSource: { kind: "name", letters: { atLeast: 8 } }, pt: [0, 2] },
      text: TOUGH,
    },
  ],
});
