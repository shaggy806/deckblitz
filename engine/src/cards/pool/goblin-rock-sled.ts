import { defineCard } from "../define.js";

// EDHREC rank 31548.
//
// The untap clause is asked as its controller's untap step comes: that step's
// turn is the one under way, so "your last turn" is the one before it
// (`attackedDuringControllersLastTurn`, as Tangle Kelp reads it). The attack
// restriction is Gorilla Pack's `unlessDefender`.

const UNTAP_TEXT = "This creature doesn't untap during your untap step if it attacked during your last turn.";
const ATTACK_TEXT = "This creature can't attack unless defending player controls a Mountain.";

export default defineCard({
  name: "Goblin Rock Sled",
  manaCost: "{1}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Goblin"],
  power: 3,
  toughness: 1,
  keywords: ["trample"],
  text: `Trample\n${UNTAP_TEXT}\n${ATTACK_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "source", filter: { attackedDuringControllersLastTurn: true } },
      doesntUntap: true,
      text: UNTAP_TEXT,
    },
    {
      affects: { scope: "self" },
      restrictions: [{ kind: "cant-attack", unlessDefender: { controls: { subtype: "Mountain" } } }],
      text: ATTACK_TEXT,
    },
  ],
});
