import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "Until the game leaves this plane": until this
// plane is turned face down as a player planeswalks away from it, when each
// card returns under its owner's control (rule 610.3); a token doesn't. An
// outlaw is one by any of the five types (rule 700.12), creature or not.
// "Players can't commit crimes": as a player casts, activates or puts a
// triggered ability on the stack, they can't choose an opponent, what an
// opponent controls or a card in an opponent's graveyard as a target (rule
// 700.13); one that needs such a target isn't cast or activated, and such a
// triggered ability is removed (603.3d). The counters go on in two lots, the
// second none where no outlaw card is exiled with it.

const ARRIVE_TEXT =
  "When you planeswalk here, exile all outlaws until the game leaves this plane. (Assassins, Mercenaries, Pirates, Rogues, and Warlocks are outlaws.)";
const CRIMES_TEXT =
  "Players can't commit crimes. (Targeting opponents, anything they control, and/or cards in their graveyards is a crime.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, put a +1/+1 counter on each creature you control, then put an additional +1/+1 counter on those creatures for each outlaw card exiled with this plane.";

const OUTLAWS = ["Assassin", "Mercenary", "Pirate", "Rogue", "Warlock"];

export default defineCard({
  name: "Jace's Thuuuuunder Junction",
  colors: [],
  types: ["plane"],
  subtypes: ["Thunder Junction"],
  text: `${ARRIVE_TEXT}\n${CRIMES_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      prohibits: [{ act: "commit-crime", who: "each-player" }],
      text: CRIMES_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "exile-all", filter: { subtypes: OUTLAWS }, untilSourceLeaves: true },
      resolve: null,
      text: ARRIVE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter-all", filter: { type: "creature", controlledBy: "you" }, counter: "+1/+1", amount: 1 },
          {
            kind: "add-counter-all",
            filter: { type: "creature", controlledBy: "you" },
            counter: "+1/+1",
            amount: { aggregate: "count", filter: { subtypes: OUTLAWS }, in: "exiled-with-source" },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
