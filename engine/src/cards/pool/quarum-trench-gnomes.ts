import { defineCard } from "../define.js";

// The Dark. "Lasts indefinitely": a `permanent` player effect whose rule names that one Plains in
// the stint it was targeted in (rule 400.7), so one that leaves and comes back is a new object.
// `insteadOf: ["W"]`: only its white mana changes (the ruling — a Plains Island's {U} stays {U}).
//
// Rulings:
//   - The ability only replaces white mana produced by the Plains. If a Plains somehow tries to produce
//     mana of a different color (for instance, if you control a Joiner Adept), this effect will not cause
//     it to produce colorless mana.

const TEXT =
  "{T}: If target Plains is tapped for mana, it produces colorless mana instead of white mana. (This effect lasts indefinitely.)";

export default defineCard({
  name: "Quarum Trench Gnomes",
  manaCost: "{3}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Gnome"],
  power: 1,
  toughness: 1,
  text: TEXT,
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [{ kind: "permanent", filter: { subtype: "Plains" } }],
      effect: {
        kind: "player-effect",
        duration: "permanent",
        manaProduction: { filter: { inSet: { targets: [0] } }, produces: "C", insteadOf: ["W"], tapper: "any" },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
