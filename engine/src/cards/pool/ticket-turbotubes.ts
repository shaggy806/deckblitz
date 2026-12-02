import { defineCard } from "../define.js";

export default defineCard({
  name: "Ticket Turbotubes",
  manaCost: "{3}",
  colors: [],
  types: ["artifact"],
  text: "{T}: Add one mana of any color.\n{3}, {T}: You get {TK} (a ticket counter).",
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [],
      resolve: null,
      effect: { kind: "add-mana", mana: "any-color", amount: 1 },
      text: "{T}: Add one mana of any color.",
    },
    {
      cost: { mana: "{3}", tap: true },
      targets: [],
      resolve: null,
      effect: { kind: "add-player-counters", counter: "ticket", amount: 1 },
      text: "{3}, {T}: You get {TK} (a ticket counter).",
    },
  ],
});
