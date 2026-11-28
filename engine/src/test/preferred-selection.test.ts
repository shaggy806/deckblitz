/**
 * Preferred Selection (need key decision:look-then-optional-sacrifice-and-pay,
 * no engine code): "At the beginning of your upkeep, look at the top two cards
 * of your library. You may sacrifice this enchantment and pay {2}{G}{G}. If you
 * do, put one of those cards into your hand. If you don't, put one of those
 * cards on the bottom of your library." A look with nothing to pick, then a
 * `may` whose cost is the mana and the enchantment itself (`costSacrifice`
 * of `isSource`), offered only while both can be paid (rule 118.3).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { viewFor } from "../view.js";
import { A, B, lands, settle, spawn, table, toLibrary, toStep, zone } from "./harness.js";

/** The top two of Alice's library: `top` above `second`. */
function stackLibrary(game: Game): { top: ObjectId; second: ObjectId } {
  const second = toLibrary(game, "Craw Wurm");
  const top = toLibrary(game, "Shivan Dragon");
  const library = game.state.zones.perPlayer[A].library;
  // Put them on top, `top` first (index 0 is the top).
  for (const id of [second, top]) library.splice(library.indexOf(id), 1);
  library.unshift(top, second);
  return { top, second };
}

describe("Preferred Selection", () => {
  it("looks first, then, paid and sacrificed, puts the chosen card into the hand; the other stays on top", () => {
    const { game, a } = table();
    const selection = spawn(game, "Preferred Selection");
    lands(game, "Forest", 4);
    const { top, second } = stackLibrary(game);
    const order: string[] = [];
    a.chooseFromZoneFn = (_view, eligible, min) => {
      order.push(`zone:${min}`);
      return min === 0 ? [] : eligible.includes(second) ? [second] : eligible.slice(0, min);
    };
    a.chooseModesFn = (_view, _min, _max, texts) => {
      order.push(`may:${texts.length}`);
      return [0];
    };
    toStep(game, "upkeep");
    settle(game);
    expect(order).toEqual(["zone:0", "may:1", "zone:1"]);
    expect(zone(game, second)).toBe("hand");
    expect(game.state.zones.perPlayer[A].library[0]).toBe(top);
    expect(zone(game, selection)).toBe("graveyard");
    expect(game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].tapped).length).toBe(4);
  });

  it("declined, one of them goes to the bottom and it stays", () => {
    const { game, a } = table();
    const selection = spawn(game, "Preferred Selection");
    lands(game, "Forest", 4);
    const { top, second } = stackLibrary(game);
    a.chooseFromZoneFn = (_view, eligible, min) => (min === 0 ? [] : eligible.includes(top) ? [top] : eligible.slice(0, min));
    a.chooseModesFn = () => [];
    toStep(game, "upkeep");
    settle(game);
    const library = game.state.zones.perPlayer[A].library;
    expect(library[0]).toBe(second);
    expect(library.at(-1)).toBe(top);
    expect(zone(game, selection)).toBe("battlefield");
  });

  it("without the mana, it isn't offered, and a card goes to the bottom", () => {
    const { game, a } = table();
    spawn(game, "Preferred Selection");
    lands(game, "Forest", 3);
    const { top } = stackLibrary(game);
    const asked: string[][] = [];
    a.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push([...texts]);
      return [0];
    };
    a.chooseFromZoneFn = (_view, eligible, min) => (min === 0 ? [] : eligible.includes(top) ? [top] : eligible.slice(0, min));
    toStep(game, "upkeep");
    settle(game);
    expect(asked).toEqual([]);
    expect(game.state.zones.perPlayer[A].library.at(-1)).toBe(top);
  });

  it("the cards looked at are hidden from the other seat", () => {
    const { game, a } = table();
    spawn(game, "Preferred Selection");
    lands(game, "Forest", 4);
    const { top, second } = stackLibrary(game);
    let seen = "";
    a.chooseModesFn = () => {
      seen = JSON.stringify(viewFor(game.state, game.registry, B));
      return [];
    };
    a.chooseFromZoneFn = (_view, eligible, min) => eligible.slice(0, min);
    toStep(game, "upkeep");
    settle(game);
    expect(seen).not.toBe("");
    for (const hidden of [top, second, "Shivan Dragon", "Craw Wurm"]) expect(seen).not.toContain(`"${hidden}"`);
  });
});
