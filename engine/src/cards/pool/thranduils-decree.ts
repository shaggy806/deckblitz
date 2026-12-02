import { defineCard } from "../define.js";

// Only a permanent spell goes to exile (`intoIf`, the spell as it is on the
// stack); any other is countered into its owner's graveyard. The permission
// follows only a card that reached exile — the graveyard is a zone a
// `grant-play` reaches too, so the `inZone` check keeps a countered instant
// from becoming castable there. It ends as the card leaves exile (rule 400.7).
export default defineCard({
  name: "Thranduil's Decree",
  manaCost: "{4}{U}{U}",
  colors: ["U"],
  types: ["instant"],
  text:
    "Counter target spell. If a permanent spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost for as long as it remains exiled.",
  targets: ["spell"],
  effect: {
    kind: "counter",
    target: 0,
    into: "exile",
    intoIf: { typesAnyOf: ["artifact", "battle", "creature", "enchantment", "land", "planeswalker"] },
    ifCountered: {
      kind: "conditional",
      condition: { kind: "target", index: 0, filter: { inZone: "exile" } },
      then: { kind: "grant-play", cards: 0, free: true, duration: "while-exiled" },
    },
  },
});
