import { defineCard } from "../define.js";

// "Tapped this turn to pay for its abilities": a tap-cost's permanent is
// journaled with the ability's source and its stint (`journaled.bySource`), so
// the dies trigger reads the War Machine's last battlefield stint (rule 603.10a)
// and a Merfolk that left and came back is a new object that wasn't (400.7).

const ATTACK = "Tap an untapped Merfolk you control: This creature can attack this turn as though it didn't have defender.";
const PUMP = "Tap an untapped Merfolk you control: This creature gets +2/+1 until end of turn.";
const DIES = "When this creature dies, destroy all Merfolk tapped this turn to pay for its abilities.";
const MERFOLK = { count: 1, filter: { subtype: "Merfolk", controlledBy: "you" }, includeSelf: true } as const;

export default defineCard({
  name: "Vodalian War Machine",
  manaCost: "{1}{U}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Wall"],
  power: 0,
  toughness: 4,
  keywords: ["defender"],
  text: `Defender (This creature can't attack.)\n${ATTACK}\n${PUMP}\n${DIES}`,
  activated: [
    {
      cost: { mana: null, tap: false, tapOthers: MERFOLK },
      targets: [],
      effect: { kind: "attack-despite-defender", target: "source" },
      resolve: null,
      text: ATTACK,
    },
    {
      cost: { mana: null, tap: false, tapOthers: MERFOLK },
      targets: [],
      effect: { kind: "modify-pt", target: "source", power: 2, toughness: 1, duration: "end-of-turn" },
      resolve: null,
      text: PUMP,
    },
  ],
  triggered: [
    {
      trigger: { on: "dies", who: "self" },
      targets: [],
      effect: {
        kind: "destroy-all",
        filter: { subtype: "Merfolk", journaled: { what: "tapped", bySource: true } },
      },
      resolve: null,
      text: DIES,
    },
  ],
});
