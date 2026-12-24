import { defineCard } from "../define.js";

export default defineCard({
  name: "Blinkmoth Nexus",
  types: ["land"],
  text:
    "{T}: Add {C}.\n" +
    "{1}: This land becomes a 1/1 Blinkmoth artifact creature with flying until end of turn. It's still a land.\n" +
    "{1}, {T}: Target Blinkmoth creature gets +1/+1 until end of turn.",
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [],
      effect: { kind: "add-mana", mana: "C", amount: 1 },
      resolve: null,
      text: "{T}: Add {C}.",
    },
    {
      cost: { mana: "{1}", tap: false },
      targets: [],
      effect: {
        kind: "become",
        target: "source",
        power: 1,
        toughness: 1,
        addTypes: ["artifact", "creature"],
        addSubtypes: ["Blinkmoth"],
        keywords: ["flying"],
        duration: "end-of-turn",
      },
      resolve: null,
      text: "{1}: This land becomes a 1/1 Blinkmoth artifact creature with flying until end of turn. It's still a land.",
    },
    {
      cost: { mana: "{1}", tap: true },
      targets: [{ kind: "permanent", filter: { type: "creature", subtype: "Blinkmoth" } }],
      effect: { kind: "modify-pt", target: 0, power: 1, toughness: 1, duration: "end-of-turn" },
      resolve: null,
      text: "{1}, {T}: Target Blinkmoth creature gets +1/+1 until end of turn.",
    },
  ],
});
