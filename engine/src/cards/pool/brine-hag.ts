import { defineCard } from "../define.js";

// Legends (LEG). EDHREC rank 31746.
//
// "Each creature that dealt damage to it this turn" is
// `dealtDamageToSourceThisTurn`, read off the Hag's damage record as it last
// existed on the battlefield (603.10a). Setting base power and toughness is
// layer 7b (613.4b), so counters and pumps still apply on top; it lasts as
// long as each creature stays the same object (400.7).

const TEXT =
  "When this creature dies, the base power and toughness of each creature that dealt damage to it this turn become 0/2. (This effect lasts indefinitely.)";

export default defineCard({
  name: "Brine Hag",
  manaCost: "{2}{U}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Hag"],
  power: 2,
  toughness: 2,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "dies", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-permanent",
        filter: { type: "creature", dealtDamageToSourceThisTurn: true },
        simultaneous: true,
        effect: { kind: "become", target: 0, power: 0, toughness: 2, duration: "permanent" },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
