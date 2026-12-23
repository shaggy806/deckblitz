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

type Field = keyof StaticAbility;

/** As true said once as ten times, whoever it is said of. `replacement` is
 * read by its event, below. */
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

export function staticAddsUp(ability: StaticAbility): boolean {
  // As it enters, only itself; every other replacement (a doubled token, a
  // raised damage) happens again for each permanent that has it.
  if (ability.replacement !== undefined && ability.replacement.event !== "enters-battlefield") return true;
  const self = ability.affects.scope === "self";
  return (Object.keys(ability) as Field[]).some((field) => {
    const said = ability[field];
    if (said === undefined || said === null || SAID_ONCE.has(field)) return false;
    return !(self && ABOUT_ITSELF.has(field));
  });
}
