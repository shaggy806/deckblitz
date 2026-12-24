/**
 * Whether ten permanents with the same static do more than one does.
 *
 * Identical tokens are kept as one object (`GameObject.stackCount`), and every
 * scan that applies statics reads an object once. That is right for "this
 * creature can't block" and for "creatures you control have haste", which is as
 * true said once as ten times. It is wrong for whatever adds up: ten copies of
 * Goblin Chieftain gave the other Goblins +1/+1, ten of Goblin Electromancer
 * took {1} off a spell (found reading the code, 2026-12-23). So a token with a
 * static that adds up isn't stacked (`Game.isStackableTokenName`).
 *
 * The fields listed are the ones known not to add up. One that isn't here, a
 * new one included, keeps its tokens apart, which is only slower.
 */

import type { StaticAbility } from "./cards/define.js";
import { insteadModify, type ReplacementSpec } from "./replacements.js";

type Field = keyof StaticAbility;

/** As true said once as ten times, whoever it is said of. `replacement` is
 * read on its own, below. */
const SAID_ONCE: ReadonlySet<Field> = new Set<Field>([
  "affects",
  "text",
  "condition",
  "replacement",
  "grantKeywords",
  "loseKeywords",
  "cantHaveKeywords",
  "restrictions",
  "prohibits",
  "goads",
  "keywordOf",
]);

/** About the permanent itself, when the static's `affects` is `self`: each
 * token of the stack has its own. */
const ABOUT_ITSELF: ReadonlySet<Field> = new Set<Field>([
  "grantPt",
  "grantPtPerCount",
  "setBasePt",
  "setBasePtFromCount",
  "protection",
  "hexproofFrom",
  "landwalk",
  "addTypes",
  "removeTypes",
  "addSubtypes",
  "setSubtypes",
  "setColors",
  "addsChosenCreatureType",
  "setsChosenColor",
  "canAttackAsThoughNoDefender",
  "attackAsThoughHaste",
  "assignAsThoughUnblocked",
  "combatDamageByToughness",
  "combatTax",
  "blockAdditional",
  "blockAdditionalPer",
  "blocksAsThoughShadow",
  "blocksAsThoughReach",
  "bandsWithOther",
  "crewsAs",
  "doesntUntap",
  "enlist",
  "exertAsItAttacks",
]);

/**
 * Whether what reads `r` applies it once for every token of a stack, each
 * being a replacement of its own: three Exalted Sunborns in one stack make
 * eight tokens of one, as three apart do. What isn't known to happens again
 * for each permanent that has it (a raised damage), so its tokens stay apart.
 */
function countedForEachToken(r: ReplacementSpec): boolean {
  switch (r.event) {
    // As it enters, only itself.
    case "enters-battlefield":
    // `Game.counterReplacementStepList` and `Game.exploreReplacements`.
    case "would-add-counter":
    case "would-explore":
      return true;
    // `Game.tokenEventPlan` and `tokenCreationMultiplier`; the ones asked, or
    // made something else, before the event are asked once a permanent.
    case "would-create-token":
      return r.becomes === undefined && r.mayTokensInsteadOneOf === undefined;
    // `Game.drawCountFor`; not the life lost beside the draw (Blood
    // Scrivener), nor what changes a whole instruction (Quantum Riddler).
    case "would-draw":
      return (
        r.who === "you" &&
        r.instruction === undefined &&
        insteadModify(r.instead)?.set !== undefined &&
        !(typeof r.instead === "object" && "also" in r.instead && r.instead.also !== undefined)
      );
    default:
      return false;
  }
}

export function staticAddsUp(ability: StaticAbility): boolean {
  // "Other Dinosaurs you control have haste": each token has it of the rest, and
  // a stack read once would have it of nobody (Regisaur Alpha).
  if ("excludeSelf" in ability.affects && ability.affects.excludeSelf === true) return true;
  if (ability.replacement !== undefined && !countedForEachToken(ability.replacement)) return true;
  const self = ability.affects.scope === "self";
  return (Object.keys(ability) as Field[]).some((field) => {
    const said = ability[field];
    if (said === undefined || said === null || SAID_ONCE.has(field)) return false;
    return !(self && ABOUT_ITSELF.has(field));
  });
}
