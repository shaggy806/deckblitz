import { describe, expect, it } from "vitest";
import { A, activate, destroy, hand, lands, pickModes, ref, settle, spawn, table, zone } from "./harness.js";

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
});
