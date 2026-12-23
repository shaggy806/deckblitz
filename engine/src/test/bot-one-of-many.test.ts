/**
 * A choice of one card among many: each different card is played out, copies
 * of one only once (`optionsOfOne`, `anyCopyOf`). A question got a dozen
 * playouts whatever it offered, dearest card first, so Zur the Enchanter's
 * search never came to All That Glitters (eight of the kept games' searches,
 * 2026-12-22).
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { POOL_CARDS } from "../cards/generated.js";
import type { ObjectId } from "../primitives.js";
import { A, table } from "./harness.js";

/** Twenty creatures with no text, each a card of its own, dearest last. */
const PLAIN = POOL_CARDS.filter(
  (d) => d.types.join() === "creature" && d.text === "" && d.keywords.length === 0 && d.faces === null && d.manaCost !== null,
)
  .slice(0, 20)
  .map((d) => d.name);

/** The names v2 plays out for "search your library for a creature card, put
 * it onto the battlefield", with `library` to search, each as often as it was
 * tried. */
function tried(library: readonly string[]): string[] {
  const { game } = table({ players: 2, deck: "Forest" });
  for (const name of library) game.debugSpawn(name, A, "library");
  game.debugApplyEffect(A, { kind: "search-library", filter: { type: "creature" }, destination: "battlefield", min: 0, max: 1 }, []);
  game.advanceUntil((s) => s.awaiting !== null);
  expect(game.state.awaiting?.kind).toBe("choose-from-zone");
  const names: string[] = [];
  const onScore = (action: Action): void => {
    if (action.type === "choose-from-zone") names.push(...action.chosen.map((id: ObjectId) => game.state.objects[id].cardName));
  };
  new EvalBotController(A, game.registry, { onScore }).act(game.controllerView(A));
  return names;
}

describe("one card chosen among many", () => {
  it("has each different card played out, past a dozen", () => {
    expect(PLAIN).toHaveLength(20);
    const names = tried(PLAIN);
    expect([...new Set(names)].sort()).toEqual([...PLAIN].sort());
  });

  it("has a card played out once however many copies there are", () => {
    const names = tried([...PLAIN.slice(0, 3), ...Array<string>(12).fill(PLAIN[3]!)]);
    expect(names.filter((name) => name === PLAIN[3])).toHaveLength(1);
    expect(new Set(names).size).toBe(4);
  });
});
