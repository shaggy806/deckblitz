// Ninjutsu (rule 702.49): an unblocked attacker goes back to the hand and a
// Ninja comes in attacking for less than it costs to cast, its combat damage
// trigger this turn instead of next. From a watched game (2026-12-22, EDHREC's
// average Yuriko deck, seed 1): four turns with an unblocked one-drop and the
// mana, and the seat cast Yuriko from the command zone for three each time and
// attacked with the one-drop alone.

const YURIKO = "Yuriko, the Tiger's Shadow";

export default {
  concept: "An unblocked attacker is swapped for a Ninja in the hand or the command zone, rather than the Ninja cast",
  from: "docs/bot-misplays.md 2026-12-22 (games read by eye, Yuriko)",
  boards: [
    {
      name: "her commander in for the unblockable one-drop, on two lands",
      why: "Two mana puts Yuriko in attacking and unblocked: a card, and each opponent loses its mana value. She can't be cast on two lands at all.",
      board: ["Island", "Swamp", "Triton Shorestalker"],
      hand: [],
      commander: YURIKO,
      round: 2,
      expect: [{ activate: YURIKO, on: 1 }, { controls: YURIKO }],
    },
    {
      name: "with three lands, still by ninjutsu and not cast",
      why: "Cast for three she waits a turn to attack and owes a tax the next time; by ninjutsu for two she hits now, and the one-drop is cast again with the third land.",
      board: ["Island", "Swamp", "Island", "Triton Shorestalker"],
      hand: [],
      commander: YURIKO,
      round: 3,
      expect: [{ activate: YURIKO, on: 1 }, { cast: "Triton Shorestalker", on: 1 }],
    },
    {
      name: "a Ninja in hand, her other attacker unblocked",
      why: "Ninja of the Deep Hours for {1}{U} by ninjutsu draws a card this turn; cast for {3}{U} it isn't castable on three lands.",
      board: ["Island", "Island", "Island", "Triton Shorestalker"],
      hand: ["Ninja of the Deep Hours"],
      round: 3,
      expect: [{ activate: "Ninja of the Deep Hours", on: 1 }],
    },
    {
      name: "with nothing to attack with, she is cast",
      why: "The control: no creature to swap, three lands, and Yuriko comes down the ordinary way.",
      board: ["Island", "Swamp", "Island"],
      hand: [],
      commander: YURIKO,
      round: 3,
      expect: [{ cast: YURIKO, on: 1 }],
    },
  ],
};
