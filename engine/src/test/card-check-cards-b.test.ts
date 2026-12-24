import { describe, expect, it } from "vitest";

import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, enter, life, named, spawn, table, toLibrary, zone, type Table } from "./harness.js";

/**
 * Faults in the shared helpers and words that write many cards, found when the
 * most played cards were read against their official text and rulings
 * (2026-12-23).
 */

describe("the lands that say 'When this land enters, sacrifice it. When you do, search …'", () => {
  const CYCLE = ["Brokers Hideout", "Cabaretti Courtyard", "Maestros Theater", "Obscura Storefront", "Riveteers Overlook"];

  /** `name` enters under alice and its enters trigger resolves: stopped at her
   * first question or priority after the sacrifice. */
  const sacrificed = (name: string): Table & { land: ObjectId } => {
    const t = table({ deck: "Plains" });
    const land = enter(t.game, name, A, { settle: false });
    t.game.advanceUntil((s) => zone(t.game, land) === "graveyard" && (s.awaiting !== null || s.priority.holder === A));
    return { ...t, land };
  };

  it("the search is an ability of its own on the stack, to answer (rule 603.12)", () => {
    for (const name of CYCLE) {
      const { game } = sacrificed(name);
      expect(game.state.awaiting, `${name} searches while its enters trigger is still resolving`).toBeNull();
      expect(game.state.zones.shared.stack).toHaveLength(1);
      expect(life(game)).toBe(20);
    }
  });

  it("the search waits for The Gitrog Monster's draw, if its controller orders them so (rule 603.3b)", () => {
    const { game, a } = table({ deck: "Plains" });
    spawn(game, "The Gitrog Monster"); // "Whenever one or more land cards are put into your graveyard from anywhere, draw a card."
    const ring = toLibrary(game, "Sol Ring");
    game.setOrdersOwnTriggers(A, true);
    // The first of the list resolves first.
    a.orderTriggersFn = (_view, triggers) =>
      triggers.map((_, i) => i).sort((x, y) => Number(triggers[y].cardName === "The Gitrog Monster") - Number(triggers[x].cardName === "The Gitrog Monster"));
    a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
    enter(game, "Cabaretti Courtyard");
    expect(named(game, "Plains")).toHaveLength(1);
    expect(zone(game, ring)).toBe("hand");
  });

  it("no card does what its 'When you do' says in the same resolution", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      [...(def.triggered ?? []), ...(def.activated ?? [])].flatMap((ability) => {
        const text = (ability.text ?? "").replace(/\([^)]*\)/g, "");
        // Exerting is no part of a resolution: its "when you do" is the
        // triggered ability itself (rule 701.43d).
        if (!/[a-z.,] When (you|they) do,/.test(text) || /\bexert\b/.test(text)) return [];
        return JSON.stringify(ability).includes('"reflexive-trigger"') ? [] : [def.name];
      }),
    );
    expect(wrong).toEqual([]);
  });
});
