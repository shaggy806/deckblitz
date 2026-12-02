/**
 * Restricted mana is spent first (2026-12-01; kept game G9TFZ, 2026-11-25:
 * pbToast's Wan Shi Tong deck, whose Séance Board reached 26 soul counters and
 * was tapped four times in 111 turns). Casting Wan Shi Tong, All-Knowing (a
 * Spirit) on eleven lands, the payment took five Islands and left the Board's
 * nine Spirit-or-instant mana untapped. Mana only some spells can spend is the
 * mana to spend on one of them; a land's is good for anything.
 */
import { describe, expect, it } from "vitest";

import { cast, lands, spawn, table, toHand } from "./harness.js";

describe("restricted mana is spent before unrestricted mana", () => {
  it("pays a Spirit with Séance Board's mana and leaves the Islands untapped", () => {
    const { game } = table({ step: "precombat-main" });
    const islands = lands(game, "Island", 11);
    const board = spawn(game, "Séance Board");
    game.state.objects[board].counters = { soul: 9 };
    const wan = toHand(game, "Wan Shi Tong, All-Knowing");
    // Read as it's cast: its enters trigger would put the Board into a library.
    cast(game, wan, { settle: false });
    expect(game.state.objects[wan].zone).toBe("stack");
    expect(game.state.objects[board].tapped).toBe(true);
    expect(islands.filter((id) => game.state.objects[id].tapped)).toHaveLength(0);
  });

  it("still pays with lands what the restricted mana can't", () => {
    const { game } = table({ step: "precombat-main" });
    const islands = lands(game, "Island", 3);
    const board = spawn(game, "Séance Board");
    game.state.objects[board].counters = { soul: 2 };
    const wan = toHand(game, "Wan Shi Tong, All-Knowing");
    // Read as it's cast: its enters trigger would put the Board into a library.
    cast(game, wan, { settle: false });
    expect(game.state.objects[wan].zone).toBe("stack");
    expect(game.state.objects[board].tapped).toBe(true);
    expect(islands.filter((id) => game.state.objects[id].tapped)).toHaveLength(3);
  });

  it("pays as much as it can and keeps the lands it leaves for anything", () => {
    const { game } = table({ step: "precombat-main" });
    const islands = lands(game, "Island", 11);
    const board = spawn(game, "Séance Board");
    game.state.objects[board].counters = { soul: 3 };
    const wan = toHand(game, "Wan Shi Tong, All-Knowing");
    cast(game, wan, { settle: false });
    expect(game.state.objects[board].tapped).toBe(true);
    expect(islands.filter((id) => game.state.objects[id].tapped)).toHaveLength(2);
  });

  it("spends a land's creature-only mana on a creature before a Forest", () => {
    const { game } = table({ step: "precombat-main" });
    const forests = lands(game, "Forest", 2);
    const ziggurat = spawn(game, "Ancient Ziggurat");
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(game.state.objects[bears].zone).toBe("battlefield");
    expect(game.state.objects[ziggurat].tapped).toBe(true);
    expect(forests.filter((id) => game.state.objects[id].tapped)).toHaveLength(1);
    // And not on a sorcery.
    const growth = toHand(game, "Rampant Growth");
    game.state.objects[ziggurat].tapped = false;
    game.state.objects[forests[0]].tapped = false;
    game.state.objects[forests[1]].tapped = false;
    cast(game, growth, { settle: false });
    expect(game.state.objects[ziggurat].tapped).toBe(false);
  });

  it("never spends it on a spell it can't pay for", () => {
    const { game } = table({ step: "precombat-main" });
    const islands = lands(game, "Island", 2);
    const board = spawn(game, "Séance Board");
    game.state.objects[board].counters = { soul: 9 };
    const stone = toHand(game, "Mind Stone");
    cast(game, stone);
    expect(game.state.objects[stone].zone).toBe("battlefield");
    expect(game.state.objects[board].tapped).toBe(false);
    expect(islands.filter((id) => game.state.objects[id].tapped)).toHaveLength(2);
  });
});
