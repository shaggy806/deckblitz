import { defineCard } from "../define.js";
import type { CardFilter } from "../../filter.js";
import { CHAOS } from "../plane-helpers.js";

// PC2. Exiling the card is a special action (its ruling): no stack, no
// response, any number of times. X is the card's mana value in hand, so {X} is
// 0 (rule 202.3e) and a split card's halves are added (202.3d); a card with a
// mana value of 0 gets no counter, so it's never suspended (702.62b) and stays
// in exile. A card with suspend of its own may still be suspended for its own
// cost. Its suspended cards stay suspended once it's turned face down.

const NONLAND: CardFilter = { notTypes: ["land"] };

const EXILE_TEXT =
  "Any time you could cast a sorcery, you may exile a nonland card from your hand with X time counters on it, where X is its mana value. If the exiled card doesn't have suspend, it gains suspend. (At the beginning of its owner's upkeep, they remove a time counter. When the last is removed, the player may cast it without paying its mana cost. If it's a creature, it has haste.)";
const CHAOS_TEXT = "Whenever chaos ensues, remove two time counters from each suspended card you own.";

export default defineCard({
  name: "Talon Gates",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: `${EXILE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "hand-size", atLeast: 1, filter: NONLAND },
      mayAnyTime: {
        sorcerySpeed: true,
        effect: {
          kind: "sequence",
          effects: [
            { kind: "look-and-choose", zone: "hand", filter: NONLAND, min: 1, max: 1, destination: "exile", unlinked: true, leftover: "stay" },
            { kind: "give-suspend", timeCounters: "mana-value" },
          ],
        },
      },
      text: EXILE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "remove-time-counters-in-exile", amount: 2, onlySuspended: true },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
