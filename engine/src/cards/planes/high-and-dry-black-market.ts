import { defineCard } from "../define.js";
import type { EffectSpec } from "../../effects.js";

// ounk (a playtest phenomenon). ♦ is the pawprint of the Season cards by
// another sign (rule 700.2i): each mode has as many as it's printed with, a
// player may choose the same one more than once (700.2d), and the total chosen
// can't be over 5. It can be less, down to nothing.
//
// Each player makes their own choice in turn order from the planar
// controller, knowing those before it, and only then does each do what they
// chose (rule 101.4), the modes in the order printed. Every set of modes
// within the budget is one answer, the fullest first.
const BUDGET = 5;
const ENCOUNTER_TEXT =
  "Whenever you planeswalk here, starting with you, each player chooses up to 5 ♦ worth of modes and may choose the same mode more than once.";
const MODES_TEXT =
  "♦ — Create a Treasure Token.\n♦ ♦ — Draw a card.\n♦ ♦ ♦ — Create a 3/2 colorless Shapeshifter creature token with Changeling.";

const several = (n: number, one: string, more: string): readonly string[] => (n === 0 ? [] : [n === 1 ? one : `${n} ${more}`]);
const steps = (n: number, effect: EffectSpec): readonly EffectSpec[] => Array.from({ length: n }, () => effect);

/** The answer that chooses these modes this many times each, done by the
 * player who gave it. */
function answer(
  treasures: number,
  cards: number,
  shapeshifters: number,
): { readonly text: string; readonly effect: EffectSpec } {
  const total = treasures + 2 * cards + 3 * shapeshifters;
  const parts = [
    ...several(treasures, "a Treasure token", "Treasure tokens"),
    ...several(shapeshifters, "a 3/2 Shapeshifter token", "3/2 Shapeshifter tokens"),
  ];
  const does = [
    ...(parts.length > 0 ? [`create ${parts.join(" and ")}`] : []),
    ...(cards > 0 ? [`draw ${cards === 1 ? "a card" : `${cards} cards`}`] : []),
  ].join(", ");
  return {
    text: total === 0 ? "no modes" : `${"♦".repeat(total)} — ${does.charAt(0).toUpperCase()}${does.slice(1)}`,
    effect: {
      kind: "as-player",
      who: "that-player",
      effect: {
        kind: "sequence",
        effects: [
          ...steps(treasures, { kind: "create-token", token: "Treasure Token", count: 1 }),
          ...steps(cards, { kind: "draw", amount: 1 }),
          ...steps(shapeshifters, { kind: "create-token", token: "3/2 Shapeshifter Token", count: 1 }),
        ],
      },
    },
  };
}

const ANSWERS = Array.from({ length: BUDGET + 1 }, (_, spare) => BUDGET - spare).flatMap((total) =>
  [0, 1].flatMap((shapeshifters) =>
    [0, 1, 2].flatMap((cards) => {
      const treasures = total - 2 * cards - 3 * shapeshifters;
      return treasures < 0 ? [] : [answer(treasures, cards, shapeshifters)];
    }),
  ),
);

export default defineCard({
  name: "High and Dry Black Market",
  colors: [],
  types: ["phenomenon"],
  text: `${ENCOUNTER_TEXT} (Then Planeswalk away from this phenomenon.)\n${MODES_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "vote", choose: true, startingWith: "you", for: { options: ANSWERS.map(({ text }) => text) } },
          ...ANSWERS.map(({ effect }, option): EffectSpec => ({ kind: "for-each-vote", option, effect })),
        ],
      },
      resolve: null,
      text: `${ENCOUNTER_TEXT}\n${MODES_TEXT}`,
    },
  ],
});
