import { defineCard } from "../define.js";

// EDHREC rank 30490.
//
// General's Regalia's redirection with Cuombajj Witches' target "of an
// opponent's choice": you name the opponent as you activate it, and they
// choose the creature — any creature, not only one they control (the ruling)
// — as it's activated (rules 602.2b, 601.2c); a new opponent each time in
// multiplayer. The source is chosen as it resolves. With no creature to
// target, it can't be activated.

const TEXT =
  "{3}, {T}: The next time a source of your choice would deal damage to you this turn, that damage is dealt to target creature of an opponent's choice instead.";

export default defineCard({
  name: "Nova Pentacle",
  manaCost: "{4}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  activated: [
    {
      cost: { mana: "{3}", tap: true },
      targets: ["creature"],
      opponentChoosesTargets: [0],
      effect: { kind: "prevent-damage-from-chosen-source", to: "you", amount: "next-time", redirectTo: 0 },
      resolve: null,
      text: TEXT,
    },
  ],
});
