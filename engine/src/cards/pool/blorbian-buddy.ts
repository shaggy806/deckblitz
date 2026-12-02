import { defineCard } from "../define.js";

export default defineCard({
  name: "Blorbian Buddy",
  manaCost: "{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Alien", "Guest"],
  power: 1,
  toughness: 1,
  keywords: ["trample"],
  text: "Trample\n{G}, {T}: You get {TK} (a ticket counter).",
  activated: [
    {
      cost: { mana: "{G}", tap: true },
      targets: [],
      resolve: null,
      effect: { kind: "add-player-counters", counter: "ticket", amount: 1 },
      text: "{G}, {T}: You get {TK} (a ticket counter).",
    },
  ],
});
