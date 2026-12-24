// The last faults of the check of the 2,000 most played cards against their text and rulings (2026-12-24): each rare, or left before
// because it had grown. Every test here failed before its fix.
import { describe, expect, it } from "vitest";
import {
  A, activate, cast, checkStateBased, counters, keywords, lands, named, ref, settle, spawn, table, toHand,
} from "./harness.js";

type Game = ReturnType<typeof table>["game"];
type ObjectId = ReturnType<typeof spawn>;

/** Priority passed until `player` has it, with the stack as it is. */
const give = (game: Game, player: typeof A): void => {
  for (let i = 0; i < 8 && game.state.priority.holder !== player; i++) game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
};
const effect = (game: Game, player: typeof A, spec: any, targets: any[] = []): void => {
  game.debugApplyEffect(player, spec, targets);
  checkStateBased(game);
  settle(game);
};

describe("Inspiring Call: \"those creatures\" are the ones a card was drawn for", () => {
  it("not a Bear that came with counters in place of the draw (Words of Wilding beside Master Biomancer)", () => {
    const { game } = table();
    const words = spawn(game, "Words of Wilding");
    spawn(game, "Master Biomancer");
    const wall = spawn(game, "Grizzly Bears");
    effect(game, A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 }, [ref(wall)]);
    lands(game, "Forest", 4);
    activate(game, words, 0);
    cast(game, toHand(game, "Inspiring Call"));
    const [bear] = named(game, "Bear Token", A);
    expect(counters(game, bear)).toBe(2);
    expect(keywords(game, wall).has("indestructible")).toBe(true);
    expect(keywords(game, bear).has("indestructible")).toBe(false);
  });
});
