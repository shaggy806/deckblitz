import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Maelstrom Nexus's grant, narrowed to spells with mana value 2 or greater
// and to the planar controller's own turns: the first such spell cast this
// turn, one cast before the game came here included. An ability with no legal
// artifact to target is removed from the stack (rule 603.3d), and one whose
// target has gone doesn't resolve (608.2b), so nobody planeswalks either way.

const CASCADE_TEXT =
  "The first spell you cast during each of your turns with mana value 2 or greater has cascade. (When you cast that spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom in a random order.)";
const CHAOS_TEXT = "When chaos ensues, gain control of target artifact. Then planeswalk.";

export default defineCard({
  name: "TARDIS Bay",
  colors: [],
  types: ["plane"],
  subtypes: ["Gallifrey"],
  text: `${CASCADE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "your-turn" },
      grantsToSpells: {
        filter: { manaValue: { op: "gte", n: 2 } },
        firstEachTurn: true,
        triggered: [
          { trigger: { on: "this-cast" }, targets: [], effect: { kind: "cascade" }, resolve: null, text: "Cascade" },
        ],
      },
      text: CASCADE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["artifact"],
      effect: {
        kind: "sequence",
        effects: [{ kind: "gain-control", target: 0, untilEndOfTurn: false }, { kind: "planeswalk" }],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
