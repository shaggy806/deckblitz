/**
 * "Has cumulative upkeep" (rule 702.24a) as a filter: `hasKeyword:
 * "cumulative-upkeep"`, read off a permanent's triggered abilities as they
 * are now (stamped `keywordOf`), printed, granted by a static or a one-shot
 * grant — Balduvian Shaman's "target white enchantment you control that
 * doesn't have cumulative upkeep", then "That enchantment gains 'Cumulative
 * upkeep {1}.'"
 */

import { describe, expect, it } from "vitest";

import { POOL_CARDS } from "../cards.js";
import { matchesFilter } from "../filter.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, activate, counters, nextTurn, pickModes, pt, ref, registryOf, spawn, table, zone } from "./harness.js";

const targetable = (game: Game, shaman: ObjectId): readonly unknown[] => {
  const action = game
    .legalActions(A)
    .find((a) => a.kind === "activate-ability" && a.source === shaman);
  if (action === undefined || action.kind !== "activate-ability") return [];
  return (action.targetOptions[0] ?? []).flatMap((t) => (t.kind === "object" ? [t.object] : []));
};
const hasUpkeep = (game: Game, id: ObjectId): boolean =>
  matchesFilter(game.state, registryOf(game), id, { hasKeyword: "cumulative-upkeep" }, { you: A });

describe("hasKeyword: cumulative-upkeep", () => {
  it("is every pool card's cumulative upkeep line, stamped keywordOf", () => {
    const printed = POOL_CARDS.filter((def) => def.text.split("\n").some((line) => /^Cumulative upkeep/.test(line)));
    expect(printed.length).toBeGreaterThan(60);
    for (const def of printed) {
      expect(def.triggered.some((t) => t.keywordOf === "cumulative-upkeep"), def.name).toBe(true);
    }
  });

  it("reads a printed one, one a static grants, and none", () => {
    const { game } = table();
    const sanctum = spawn(game, "Inner Sanctum");
    const honor = spawn(game, "Honor of the Pure");
    spawn(game, "Breath of Dreams");
    const bears = spawn(game, "Grizzly Bears", B);
    const ogre = spawn(game, "Gray Ogre", B);
    expect(hasUpkeep(game, sanctum)).toBe(true);
    expect(hasUpkeep(game, honor)).toBe(false);
    // Breath of Dreams: "Green creatures have 'Cumulative upkeep {1}.'"
    expect(hasUpkeep(game, bears)).toBe(true);
    expect(hasUpkeep(game, ogre)).toBe(false);
  });
});

describe("Balduvian Shaman", () => {
  it("targets only a white enchantment you control without cumulative upkeep", () => {
    const { game } = table();
    const shaman = spawn(game, "Balduvian Shaman");
    const honor = spawn(game, "Honor of the Pure");
    const sanctum = spawn(game, "Inner Sanctum");
    spawn(game, "Bad Moon");
    spawn(game, "Honor of the Pure", B);
    expect(targetable(game, shaman)).toEqual([honor]);
    expect(targetable(game, shaman)).not.toContain(sanctum);
  });

  it("changes a colour word, and the enchantment gains cumulative upkeep {1} for good", () => {
    const { game, a } = table();
    const shaman = spawn(game, "Balduvian Shaman");
    const honor = spawn(game, "Honor of the Pure");
    const knight = spawn(game, "White Knight");
    const bears = spawn(game, "Grizzly Bears");
    const words: string[] = ["white", "green"];
    let asked = 0;
    a.chooseCreatureTypeFn = () => words[asked++];
    activate(game, shaman, 0, { targets: [ref(honor)] });
    expect(asked).toBe(2);
    // "White creatures you control get +1/+1" now reads green.
    expect(pt(game, bears)).toEqual({ power: 3, toughness: 3 });
    expect(pt(game, knight)).toEqual({ power: 2, toughness: 2 });
    // It has cumulative upkeep now, so the Shaman can't choose it again.
    expect(hasUpkeep(game, honor)).toBe(true);
    expect(targetable(game, shaman)).toEqual([]);
    // A's next upkeep: an age counter, then {1} or the sacrifice — A has no
    // mana, so it goes.
    pickModes(a);
    nextTurn(game);
    expect(zone(game, honor)).toBe("battlefield");
    nextTurn(game);
    expect(zone(game, honor)).toBe("graveyard");
  });

  it("is paid for each age counter like a printed one", () => {
    const { game, a } = table();
    const shaman = spawn(game, "Balduvian Shaman");
    const honor = spawn(game, "Honor of the Pure");
    spawn(game, "Plains");
    a.chooseCreatureTypeFn = (_v, _s, options) => options[0];
    activate(game, shaman, 0, { targets: [ref(honor)] });
    pickModes(a, 0);
    nextTurn(game);
    nextTurn(game);
    expect(zone(game, honor)).toBe("battlefield");
    expect(counters(game, honor, "age")).toBe(1);
  });
});
