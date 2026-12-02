import { BEFORE_BLOCKERS_ANY_TURN } from "../helpers.js";
import { defineCard } from "../define.js";

// EDHREC rank 31526. Ruling: with several combat phases in a turn, it can be
// cast only before the first combat's declare blockers step
// (`BEFORE_BLOCKERS_ANY_TURN`). "Doesn't have rampage" is asked as it
// resolves, of the rampage abilities the creature has now, printed or
// granted (`hasKeyword: "rampage"`, the triggers stamped `keywordOf`);
// rampage of any N counts.

const TIMING_TEXT = "Cast this spell only before blockers are declared.";
const EFFECT_TEXT =
  "Target creature gains first strike until end of turn. If it doesn't have rampage, that creature gains rampage 2 until end of turn. (Whenever the creature becomes blocked, it gets +2/+2 until end of turn for each creature blocking it beyond the first.)";
const RAMPAGE_TEXT =
  "Rampage 2 (Whenever this creature becomes blocked, it gets +2/+2 until end of turn for each creature blocking it beyond the first.)";

const beyondTheFirst = { product: [2, { difference: [{ blockersOf: "source" }, 1] }] } as const;

export default defineCard({
  name: "Rapid Fire",
  manaCost: "{3}{W}",
  colors: ["W"],
  types: ["instant"],
  text: `${TIMING_TEXT}\n${EFFECT_TEXT}`,
  castOnlyIf: BEFORE_BLOCKERS_ANY_TURN,
  targets: ["creature"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "grant-keyword", target: 0, keyword: "first-strike", duration: "end-of-turn" },
      {
        kind: "conditional",
        condition: { kind: "target", index: 0, filter: { not: { hasKeyword: "rampage" } } },
        then: {
          kind: "grant-triggered",
          target: 0,
          duration: "end-of-turn",
          ability: {
            keywordOf: "rampage",
            trigger: { on: "becomes-blocked", who: "self" },
            targets: [],
            effect: { kind: "modify-pt", target: "source", power: beyondTheFirst, toughness: beyondTheFirst, duration: "end-of-turn" },
            resolve: null,
            text: RAMPAGE_TEXT,
          },
        },
      },
    ],
  },
});
