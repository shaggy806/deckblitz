import { describe, expect, it } from "vitest";
import { A, activate, lands, spawn, table, zone } from "./harness.js";
import type { ObjectId } from "../primitives.js";

// Spawnsire of Ulamog's "{20}: Cast any number of Eldrazi spells from among
// cards you own outside the game without paying their mana costs" — a
// `cast-now` with `from: "outside-the-game"`: the caster's sideboard (rule
// 400.11a), none in a Commander game (903.5e).

const outsideNamed = (game: ReturnType<typeof table>["game"], name: string): ObjectId => {
  const id = (game.state.outside?.[A] ?? []).find((o) => game.state.objects[o].cardName === name);
  if (id === undefined) throw new Error(`no ${name} outside the game`);
  return id;
};

describe("Spawnsire of Ulamog", () => {
  it("casts any number of Eldrazi cards from the sideboard, free, and offers no other card", () => {
    const { game, a } = table({ sideboard: ["Pathrazer of Ulamog", "Emrakul's Hatcher", "Legion Angel"] });
    const spawnsire = spawn(game, "Spawnsire of Ulamog");
    lands(game, "Wastes", 20);
    const pathrazer = outsideNamed(game, "Pathrazer of Ulamog");
    const hatcher = outsideNamed(game, "Emrakul's Hatcher");
    const angel = outsideNamed(game, "Legion Angel");
    const offered = new Set<ObjectId>();
    const castCards: ObjectId[] = [];
    a.chooseCastNowFn = (_v, offer) => {
      for (const way of offer.casts) offered.add(way.card);
      const way = offer.casts[0];
      if (way === undefined) return null;
      castCards.push(way.card);
      return { type: "cast-spell", player: A, card: way.card, targets: [], via: way.via, free: true };
    };
    activate(game, spawnsire, 1);
    expect(offered.has(angel)).toBe(false);
    expect(new Set(castCards)).toEqual(new Set([pathrazer, hatcher]));
    expect([zone(game, pathrazer), zone(game, hatcher)]).toEqual(["battlefield", "battlefield"]);
    expect(zone(game, angel)).toBe("outside");
    // Every land paid the {20}; nothing more was spent on the free casts.
    expect(game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].cardName === "Wastes" && game.state.objects[id].tapped !== true)).toHaveLength(0);
  });

  it("may cast none of them", () => {
    const { game, a } = table({ sideboard: ["Pathrazer of Ulamog"] });
    const spawnsire = spawn(game, "Spawnsire of Ulamog");
    lands(game, "Wastes", 20);
    let asked = false;
    a.chooseCastNowFn = () => {
      asked = true;
      return null;
    };
    activate(game, spawnsire, 1);
    expect(asked).toBe(true);
    expect(zone(game, outsideNamed(game, "Pathrazer of Ulamog"))).toBe("outside");
  });

  it("finds nothing in a Commander game, which uses no sideboard (rule 903.5e)", () => {
    const { game, a } = table({ commanders: ["Kozilek, the Great Distortion"], sideboard: ["Pathrazer of Ulamog"] });
    expect(Object.values(game.state.objects).some((o) => o.cardName === "Pathrazer of Ulamog")).toBe(false);
    const spawnsire = spawn(game, "Spawnsire of Ulamog");
    lands(game, "Wastes", 20);
    let asked = false;
    a.chooseCastNowFn = () => {
      asked = true;
      return null;
    };
    activate(game, spawnsire, 1);
    expect(asked).toBe(false);
    expect(zone(game, spawnsire)).toBe("battlefield");
  });

  it("makes two Eldrazi Spawn for {4}", () => {
    const { game } = table();
    const spawnsire = spawn(game, "Spawnsire of Ulamog");
    lands(game, "Wastes", 4);
    const before = game.state.zones.shared.battlefield.length;
    activate(game, spawnsire, 0);
    const spawnCount = game.state.zones.shared.battlefield
      .map((id) => game.state.objects[id])
      .filter((o) => o.cardName === "Eldrazi Spawn Token")
      .reduce((n, o) => n + (o.stackCount ?? 1), 0);
    expect(spawnCount).toBe(2);
    expect(game.state.zones.shared.battlefield.length).toBeGreaterThan(before);
  });
});
