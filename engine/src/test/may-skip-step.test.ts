import { describe, expect, it } from "vitest";
import { A, nextTurn, pickModes, spawn, table, zone } from "./harness.js";

// "If you would begin your draw step, you may skip that step instead. If you
// do, you gain 2 life" (Fasting — `StaticAbility.maySkipStep`, rules 614.1b,
// 614.10): asked of its controller as their draw step would begin, mode 0
// skipping with Fasting and the last mode not.

const handSize = (game: ReturnType<typeof table>["game"]): number => game.state.zones.perPlayer[A].hand.length;

describe("an optional skip of the draw step (Fasting)", () => {
  it("skipped: no card drawn, 2 life gained, Fasting stays", () => {
    const { game, a } = table();
    const fasting = spawn(game, "Fasting");
    pickModes(a, 0);
    nextTurn(game); // Bob's turn
    const before = handSize(game);
    const asked: string[] = [];
    a.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push(...(texts ?? []));
      return [0];
    };
    nextTurn(game); // Alice's
    expect(asked[0]).toContain("Skip your draw step");
    expect(handSize(game)).toBe(before);
    expect(game.state.players[A].life).toBe(22);
    expect(zone(game, fasting)).toBe("battlefield");
    expect(game.state.objects[fasting].counters.hunger).toBe(1);
  });

  it("declined: the card is drawn, and Fasting's draw trigger destroys it", () => {
    const { game, a } = table();
    const fasting = spawn(game, "Fasting");
    nextTurn(game);
    const before = handSize(game);
    pickModes(a, 1);
    nextTurn(game);
    expect(handSize(game)).toBe(before + 1);
    expect(game.state.players[A].life).toBe(20);
    expect(zone(game, fasting)).toBe("graveyard");
  });

  it("beside a static skip (Necropotence), taking Fasting's still gains the life", () => {
    const { game, a } = table();
    spawn(game, "Fasting");
    spawn(game, "Necropotence");
    nextTurn(game);
    const before = handSize(game);
    pickModes(a, 0);
    nextTurn(game);
    expect(handSize(game)).toBe(before);
    expect(game.state.players[A].life).toBe(22);
  });

  it("declined beside a static skip: the step is skipped all the same, no life", () => {
    const { game, a } = table();
    const fasting = spawn(game, "Fasting");
    spawn(game, "Necropotence");
    nextTurn(game);
    const before = handSize(game);
    pickModes(a, 1);
    nextTurn(game);
    expect(handSize(game)).toBe(before);
    expect(game.state.players[A].life).toBe(20);
    expect(zone(game, fasting)).toBe("battlefield");
  });

  it("taken, a 'skip your next draw step' waits for the next one (rule 614.10a)", () => {
    const { game, a } = table();
    spawn(game, "Fasting");
    nextTurn(game);
    game.state.players[A].stepsToSkip = { draw: 1 };
    pickModes(a, 0);
    nextTurn(game);
    expect(game.state.players[A].stepsToSkip).toEqual({ draw: 1 });
  });

  it("five upkeeps: the fifth hunger counter destroys it", () => {
    const { game, a } = table();
    const fasting = spawn(game, "Fasting");
    pickModes(a, 0);
    for (let i = 0; i < 10; i++) nextTurn(game);
    expect(zone(game, fasting)).toBe("graveyard");
    expect(game.state.players[A].life).toBe(28);
  });
});
