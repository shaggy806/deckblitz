import { defineCard } from "../define.js";
import type { EffectSpec } from "../../effects.js";

// ounk (a playtest phenomenon). Three questions, each asked of the next player
// round the table from the planar controller (with two players the other one
// answers the first and the last), then the ability those words fill in. None
// says what its word is for, as the card asks: nothing hides the printed text.
//
// The keyword counters are rule 122.1b's. "A [permanent]" is any permanent of
// the type on the battlefield, chosen by each player as this resolves, in turn
// order; then every token is created at once (101.4), entering with the keyword
// counter, and its player puts the +1/+1 counters on it. One that isn't a
// creature then becomes a 0/0 one, before state-based actions see it (704.3).
const WORDS_TEXT =
  "When you encounter this phenomenon, starting with the next player in turn order, that player chooses a permanent type. The next player chooses a number between 1 and 10. The next player chooses a keyword counter. Then reveal and resolve the following ability with those words. (don't reveal the second ability before the words have been chosen!)";
const ABILITY_TEXT =
  "Each player creates a token that's a copy of a [permanent] and puts [number] +1/+1 counters on it. If it's not a creature, it becomes a 0/0 creature in addition to its other types. It enters with [keyword] counter.";

const PERMANENT_TYPES = ["artifact", "battle", "creature", "enchantment", "land", "planeswalker"] as const;
const KEYWORDS = [
  "flying",
  "first-strike",
  "double-strike",
  "deathtouch",
  "decayed",
  "exalted",
  "haste",
  "hexproof",
  "indestructible",
  "lifelink",
  "menace",
  "reach",
  "shadow",
  "trample",
  "vigilance",
] as const;

const named = (word: string): string => `${word.charAt(0).toUpperCase()}${word.slice(1)}`.replace("-", " ");

/** `effect` with "you" the next player after whoever "you" is. */
const nextPlayer = (effect: EffectSpec): EffectSpec => ({ kind: "as-player", who: "player-to-your-left", effect });

const choice = (modes: readonly { readonly text: string; readonly effect: EffectSpec }[]): EffectSpec => ({
  kind: "modal",
  minModes: 1,
  maxModes: 1,
  modes,
});

/** The second ability, the number chosen being "x". */
const filledIn = (type: (typeof PERMANENT_TYPES)[number], keyword: string): EffectSpec => ({
  kind: "as-player",
  who: "active-player",
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "vote",
        choose: true,
        startingWith: "active-player",
        for: { permanent: { type }, prompt: `Choose ${/^[aeiou]/.test(type) ? "an" : "a"} ${type} to create a token copy of` },
      },
      {
        kind: "for-each-voted",
        which: "voted",
        eachVote: true,
        simultaneous: true,
        effect: {
          kind: "as-player",
          who: "that-player",
          effect: {
            kind: "create-token-copy",
            of: 0,
            count: 1,
            withCounters: { kind: keyword, amount: 1 },
            thenCounters: { kind: "+1/+1", amount: "x" },
          },
        },
      },
      {
        kind: "become",
        filter: { thisWay: "created", notTypes: ["creature"] },
        addTypes: ["creature"],
        power: 0,
        toughness: 0,
        duration: "permanent",
      },
    ],
  },
});

export default defineCard({
  name: "Mad Labs",
  colors: [],
  types: ["phenomenon"],
  text: `${WORDS_TEXT}\n${ABILITY_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: nextPlayer(
        choice(
          PERMANENT_TYPES.map((type) => ({
            text: named(type),
            effect: nextPlayer({
              kind: "choose-value",
              value: "number",
              min: 1,
              max: 10,
              prompt: "Choose a number between 1 and 10",
              then: nextPlayer(choice(KEYWORDS.map((keyword) => ({ text: `${named(keyword)} counter`, effect: filledIn(type, keyword) })))),
            }),
          })),
        ),
      ),
      resolve: null,
      text: `${WORDS_TEXT}\n${ABILITY_TEXT}`,
    },
  ],
});
