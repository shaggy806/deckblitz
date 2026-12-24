import { defineCard } from "../define.js";
import type { StaticAbility } from "../define.js";
import type { CardFilter } from "../../filter.js";
import type { Color } from "../../mana.js";

// EDHREC rank 30018. The Dark.
//
// One static per ability: flying, first strike, trample, its variant trample
// over planeswalkers (702.1c, 702.19c), and protection from each color (rule
// 702.16a), each while some one opponent controls a creature not named Escaped
// Shapeshifter with that ability (the ruling: any opponent, in a multiplayer
// game). "Protection from any color" is each color an
// opponent's creature has protection from (`protectionFromColor`; "from all
// colors" is protection from each, 702.16h); protection from everything
// (702.16j) names no color. Reading their creatures' keywords while folding
// its own is a dependency the engine doesn't order (the gap noted for
// layers); "not named Escaped Shapeshifter" keeps two from reading each other.

const TEXT =
  "As long as an opponent controls a creature with flying not named Escaped Shapeshifter, this creature has flying. The same is true for first strike, trample, and protection from any color.";

const whileOpponentHas = (filter: CardFilter): StaticAbility["condition"] => ({
  kind: "opponent-controls",
  filter: { type: "creature", notName: "Escaped Shapeshifter", ...filter },
  atLeast: 1,
});

const KEYWORDS = ["flying", "first-strike", "trample", "trample-over-planeswalkers"] as const;
const COLORS: readonly Color[] = ["W", "U", "B", "R", "G"];

export default defineCard({
  name: "Escaped Shapeshifter",
  manaCost: "{3}{U}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Shapeshifter"],
  power: 3,
  toughness: 4,
  text: TEXT,
  static: [
    ...KEYWORDS.map(
      (keyword): StaticAbility => ({
        affects: { scope: "self" },
        condition: whileOpponentHas({ keyword }),
        grantKeywords: [keyword],
        text: TEXT,
      }),
    ),
    ...COLORS.map(
      (color): StaticAbility => ({
        affects: { scope: "self" },
        condition: whileOpponentHas({ protectionFromColor: color }),
        protection: { colors: [color] },
        text: TEXT,
      }),
    ),
  ],
});
