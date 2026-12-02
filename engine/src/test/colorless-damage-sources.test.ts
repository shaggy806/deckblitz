/**
 * "Black and/or red permanents and spells are colorless sources of damage"
 * (Ghostly Flame — `StaticAbility.colorlessDamageSources`): the damage is
 * looked at as a colorless source's — protection from red (rule 702.16e)
 * doesn't prevent it, "a red source" replacement doesn't reach it — while
 * the source itself keeps its colours for targeting (the rulings).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, cast, lands, life, pickPermanents, ref, spawn, table, toHand, zone } from "./harness.js";

const damage = (game: Game, id: ObjectId): number => game.state.objects[id].damageMarked;

describe("Ghostly Flame", () => {
  it("lets a red spell's damage through protection from red", () => {
    const { game } = table();
    const walker = spawn(game, "Kor Firewalker", B);
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Pyroclasm"));
    expect(zone(game, walker)).toBe("battlefield");
    expect(damage(game, walker)).toBe(0);

    spawn(game, "Ghostly Flame", B);
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Pyroclasm"));
    expect(zone(game, walker)).toBe("graveyard");
  });

  it("leaves the spell red for targeting: protection from red still can't be targeted", () => {
    const { game } = table();
    spawn(game, "Ghostly Flame");
    const walker = spawn(game, "Kor Firewalker", B);
    lands(game, "Mountain", 1);
    expect(() => cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(walker)] })).toThrow(/target/i);
  });

  it("is no red source to a shield's follow-up: Honorable Passage prevents but deals nothing back", () => {
    const { game, a } = table();
    spawn(game, "Ghostly Flame", B);
    lands(game, "Plains", 2);
    const bears = spawn(game, "Grizzly Bears", A);
    const goblin = spawn(game, "Raging Goblin", B);
    pickPermanents(a, goblin);
    cast(game, toHand(game, "Honorable Passage"), { targets: [ref(bears)] });
    game.debugApplyEffect(B, { kind: "damage", amount: 3, target: 0 }, [ref(bears)], { source: goblin });
    expect(damage(game, bears)).toBe(0);
    expect(life(game, B)).toBe(20);
  });

  it("keeps a red source's damage out of a red-source replacement", () => {
    const { game } = table();
    const keld = {
      kind: "replacement-effect",
      duration: "end-of-turn",
      replacement: { event: "would-deal-damage", instead: { modify: { plus: 2 } }, source: { colors: ["R"], controlledBy: "you" } },
    } as const;
    game.debugApplyEffect(A, keld, []);
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [{ kind: "player", player: B }] });
    expect(life(game, B)).toBe(15);

    spawn(game, "Ghostly Flame", B);
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [{ kind: "player", player: B }] });
    expect(life(game, B)).toBe(12);
  });
});
