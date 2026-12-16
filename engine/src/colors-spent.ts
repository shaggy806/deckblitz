import type { CardDefinition } from "./cards/define.js";

const memo = new WeakMap<CardDefinition, boolean>();

/** Whether `def` counts the colours of mana spent to cast it: converge, the
 * `manaSpentOf` amount with `count: "colors"`, or sunburst. */
export function countsColorsSpent(def: CardDefinition): boolean {
  let reads = memo.get(def);
  if (reads === undefined) {
    const text = JSON.stringify([def.effect, def.castModal, def.triggered, def.static, def.targets]);
    reads = (text.includes('"manaSpentOf":"source"') && text.includes('"count":"colors"')) || text.includes('"sunburst":true');
    memo.set(def, reads);
  }
  return reads;
}
