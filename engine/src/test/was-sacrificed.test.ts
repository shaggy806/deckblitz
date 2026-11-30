import { describe, expect, it } from "vitest";
import { A, activate, destroy, hand, lands, pickFromZone, pickModes, ref, settle, spawn, table, zone } from "./harness.js";

/**
 * `CardFilter.wasSacrificed`: a permanent that left the battlefield by being
 * sacrificed (rule 701.21a), read as it last existed — stamped on its
 * last-known information as the sacrifice moves it, so a trigger on its
 * leaving already knows (Urza's Miter's "if it wasn't sacrificed").
 */
describe("Urza's Miter", () => {
  it("draws for {3} when an artifact you control is destroyed", () => {
    const { game, a } = table();
    spawn(game, "Urza's Miter");
    const stone = spawn(game, "Mind Stone");
    const wastes = lands(game, "Wastes", 3);
    const before = hand(game).length;
    pickModes(a, 0);
    destroy(game, stone);
    expect(zone(game, stone)).toBe("graveyard");
    expect(hand(game)).toHaveLength(before + 1);
    expect(wastes.every((id) => game.state.objects[id].tapped)).toBe(true);
  });

  it("doesn't trigger for an artifact sacrificed to pay a cost", () => {
    const { game } = table();
    spawn(game, "Urza's Miter");
    const stone = spawn(game, "Mind Stone");
    const wastes = lands(game, "Wastes", 4);
    const before = hand(game).length;
    activate(game, stone, 1);
    expect(zone(game, stone)).toBe("graveyard");
    // Mind Stone's own draw, and no offer to pay for the Miter's.
    expect(hand(game)).toHaveLength(before + 1);
    expect(wastes.filter((id) => game.state.objects[id].tapped)).toHaveLength(1);
  });

  it("doesn't trigger for an artifact sacrificed by an effect", () => {
    const { game } = table();
    spawn(game, "Urza's Miter");
    const stone = spawn(game, "Mind Stone");
    lands(game, "Wastes", 3);
    const before = hand(game).length;
    game.debugApplyEffect(A, { kind: "sacrifice-target", target: 0 }, [ref(stone)]);
    settle(game);
    expect(zone(game, stone)).toBe("graveyard");
    expect(game.state.awaiting).toBeNull();
    expect(hand(game)).toHaveLength(before);
  });

  it("doesn't trigger for an artifact sacrificed while an optional replacement's answer held its move", () => {
    const { game, a } = table();
    spawn(game, "Urza's Miter");
    spawn(game, "Pulmonic Sliver");
    const construct = spawn(game, "Sliver Construct");
    const wastes = lands(game, "Wastes", 3);
    const before = hand(game).length;
    // Declines Pulmonic Sliver's "you may put it on top of its library".
    const asked = pickFromZone(a);
    game.debugApplyEffect(A, { kind: "sacrifice-target", target: 0 }, [ref(construct)]);
    settle(game);
    expect(asked.offered).toContain(construct);
    expect(zone(game, construct)).toBe("graveyard");
    expect(game.state.objects[construct].lastKnown?.sacrificed).toBe(true);
    expect(hand(game)).toHaveLength(before);
    expect(wastes.some((id) => game.state.objects[id].tapped)).toBe(false);
  });

  it("a stack of tokens woken to be asked about one by one still reads as sacrificed", () => {
    const { game, a } = table();
    spawn(game, "Pulmonic Sliver");
    game.debugApplyEffect(A, { kind: "create-token", token: "Sliver Token", count: 3 });
    settle(game);
    const asked = pickFromZone(a);
    const from = game.state.eventLog.length;
    game.debugApplyEffect(A, { kind: "sacrifice-all", who: "you", filter: { subtype: "Sliver", token: true } });
    settle(game);
    expect(asked.offered).toHaveLength(3);
    const left = game.state.eventLog
      .slice(from)
      .flatMap((e) => (e.type === "permanent-left-battlefield" ? [e.object] : []));
    expect(left).toHaveLength(3);
    for (const id of left) {
      const was = game.state.objects[id]?.lastKnown ?? game.state.ceasedTokens?.[id];
      expect(was?.sacrificed).toBe(true);
    }
  });
});
