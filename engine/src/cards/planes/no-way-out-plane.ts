import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card, named apart from Duskmourn's sorcery No Way
// Out, as Math is for Blockers is. A plane "enters" as it's turned face up, the
// starting plane too: its counters are on it from then (as rule 614.1c has it
// for a permanent), so there is no moment to planeswalk before they are. Any
// planeswalk is replaced, whatever would cause it (rule 614.6), and what
// ensues is an ordinary chaos: its own chaos ability, which takes one counter
// off. With the last gone, the next planeswalk goes ahead. "Whenever Chaos
// ensures" is "whenever chaos ensues". Each player chooses in turn order from
// the planar controller, and the permanents turn face up together (101.4).

const ENTERS_TEXT = "No Way Out enters with three dread counters.";
const LEAVE_TEXT =
  "You can never leave — If a player would planeswalk while this plane has dread counters, chaos ensues instead.";
const ROLL_TEXT = "Whenever you roll the planar die, manifest dread.";
const CHAOS_TEXT =
  "Whenever Chaos ensures each player may turn a face-down permanent they control face-up. Remove a dread counter from this plane.";

export default defineCard({
  name: "No Way Out (Plane)",
  colors: [],
  types: ["plane"],
  subtypes: ["Duskmourn"],
  text: `${ENTERS_TEXT}\n${LEAVE_TEXT}\n${ROLL_TEXT} (Look at the top two cards of your library. Put one onto the battlefield face down as a 2/2 creature and the other into your graveyard. Turn it face up any time for its mana cost if it's a creature card.)\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "enters-battlefield", counters: { kind: "dread", amount: 3 } },
      text: ENTERS_TEXT,
    },
    {
      affects: { scope: "self" },
      condition: { kind: "self-counters", counter: "dread", compare: { op: "gte", n: 1 } },
      replacement: { event: "would-planeswalk", who: "any-player", instead: { effect: { kind: "chaos-ensues" } } },
      text: LEAVE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "rolls-planar-die", who: "you" },
      targets: [],
      effect: { kind: "manifest-dread" },
      resolve: null,
      text: ROLL_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "for-each-player",
            who: "each-player",
            choicesHeld: true,
            effect: {
              kind: "choose-permanents",
              chooser: "that-player",
              controlledByPlayer: "that-player",
              filter: { faceDown: true },
              min: 0,
              upTo: 1,
              then: { kind: "turn-face-up", target: 0, atRelease: true },
              prompt: "You may turn a face-down permanent you control face up",
            },
          },
          { kind: "remove-counter", target: "source", counter: "dread", amount: 1 },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
