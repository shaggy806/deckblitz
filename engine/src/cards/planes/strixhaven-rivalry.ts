import { defineCard } from "../define.js";
import type { CardFilter } from "../../filter.js";
import type { Color } from "../../mana.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. Strixhaven's five colleges, each its two colors and
// nothing more. Each player enrolls in turn from the active player, knowing
// the choices before theirs (rule 101.4): nothing says it's secret, and two
// may pick one college. The plane keeps the choices (rule 607.2d) while it's
// face up; "your college" is the caster's. Nobody has one if the game began
// here (rule 901.5: nothing triggers), and a colorless spell shares no color.

const ENROLL_TEXT =
  "When you planeswalk here, each player enrolls in a Strixhaven college for as long this plane remains face up.";
const CAST_TEXT =
  "Whenever you cast a spell that shares a color with your college, put a +1/+1 counter on up to one target creature.";
const CHAOS_TEXT =
  "Whenever chaos ensues, double the number of each kind of counter on any number of target permanents you control.";

const COLLEGES: readonly (readonly [string, string, readonly [Color, Color]])[] = [
  ["Lorehold", "red and white", ["R", "W"]],
  ["Prismari", "blue and red", ["U", "R"]],
  ["Quandrix", "green and blue", ["G", "U"]],
  ["Silverquill", "white and black", ["W", "B"]],
  ["Witherbloom", "black and green", ["B", "G"]],
];

/** A spell of its caster's college's colors. */
const OF_YOUR_COLLEGE: CardFilter = {
  anyOf: COLLEGES.map(([college, , [one, other]]) => ({
    controllerChoseOnEnter: college,
    anyOf: [{ colors: [one] }, { colors: [other] }],
  })),
};

export default defineCard({
  name: "Strixhaven Rivalry",
  colors: [],
  types: ["plane"],
  subtypes: ["Arcavios"],
  text: `${ENROLL_TEXT}\n${CAST_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "each-player-may",
        who: "each-player",
        prompt: "Enroll in a Strixhaven college",
        choices: COLLEGES.map(([college, colors]) => ({
          text: `${college}: ${colors}`,
          effect: { kind: "note", word: college, by: "that-player" },
        })),
      },
      resolve: null,
      text: ENROLL_TEXT,
    },
    {
      trigger: { on: "cast-spell", who: "you", filter: OF_YOUR_COLLEGE },
      targets: [{ kind: "optional", of: "creature" }],
      effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 },
      resolve: null,
      text: CAST_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "any-number", of: { kind: "permanent", whose: "you", filter: {} } }],
      effect: { kind: "for-each-target", from: 0, effect: { kind: "double-counters", target: 0 } },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
