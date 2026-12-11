import { defineCard } from "../define.js";

// EDHREC rank 20177.

export default defineCard({
  name: "Shai-Hulud",
  manaCost: "{6}{G}{G}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Wurm"],
  power: 12,
  toughness: 12,
  keywords: ["trample", "indestructible"],
  text: "Trample, indestructible\nWhen this creature enters, destroy all artifacts and enchantments. For each player who controlled a permanent destroyed this way, search your library for a basic land card or a Desert card. Put those cards onto the battlefield tapped, then shuffle.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      // "For each player who controlled a permanent destroyed this way": the
      // players with one or more of the destroyed permanents, each counted
      // by the controller it had as it was destroyed. One search for that
      // many cards, all put onto the battlefield together, then one shuffle.
      effect: {
        kind: "sequence",
        effects: [
          { kind: "destroy-all", filter: { typesAnyOf: ["artifact", "enchantment"] } },
          {
            kind: "search-library",
            filter: { anyOf: [{ supertype: "basic", type: "land" }, { subtype: "Desert" }] },
            destination: "battlefield",
            enterTapped: true,
            min: 0,
            max: {
              countPlayers: "each-player",
              where: { kind: "amounts", left: { thisWay: "destroyed", who: "that-player" }, op: "gte", right: 1 },
            },
          },
        ],
      },
      resolve: null,
      text: "When this creature enters, destroy all artifacts and enchantments. For each player who controlled a permanent destroyed this way, search your library for a basic land card or a Desert card. Put those cards onto the battlefield tapped, then shuffle.",
    },
  ],
});
