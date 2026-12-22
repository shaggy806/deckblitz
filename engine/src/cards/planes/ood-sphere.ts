import type { TargetSpec } from "../../target.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Every player's noncreature spells (`allSpells`) have convoke. "Those
// creatures" are the ones goaded this way: an effect doesn't tap one and no
// cost is paid by tapping it (its ruling), until the roller's next turn, though
// an attack still does (`become-tapped`).
const CONVOKE =
  "Song of the Ood — Noncreature spells have convoke. (A player's creatures can help cast those spells. Each creature they tap while casting a noncreature spell pays for {1} or one mana of that creature's color.)";
const RED_EYE =
  "Red-Eye — Whenever chaos ensues, for each opponent, goad up to one target creature that opponent controls. Until your next turn, those creatures can't become tapped unless they're being declared as attackers.";

/** "Up to one target creature that opponent controls", an optional slot per
 * opponent seat (Havoc Eater's shape). */
const perOpponent = (seat: number): TargetSpec => ({
  kind: "optional",
  of: { kind: "permanent", whose: { seat }, filter: { type: "creature" } },
});

const SLOTS = [0, 1, 2] as const;

export default defineCard({
  name: "Ood Sphere",
  colors: [],
  types: ["plane"],
  subtypes: ["Horsehead Nebula"],
  text: `${CONVOKE}\n${RED_EYE}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToSpells: { allSpells: true, filter: { notTypes: ["creature"] }, convoke: true },
      text: CONVOKE,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [perOpponent(1), perOpponent(2), perOpponent(3)],
      effect: {
        kind: "sequence",
        effects: [
          ...SLOTS.map((target) => ({ kind: "goad" as const, target })),
          ...SLOTS.map((target) => ({
            kind: "prohibit" as const,
            prohibits: [{ act: "become-tapped" as const, target }],
            duration: "until-your-next-turn" as const,
          })),
        ],
      },
      resolve: null,
      text: RED_EYE,
    },
  ],
});
