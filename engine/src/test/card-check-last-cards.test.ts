// The last faults of the check of the 2,000 most played cards against their text and rulings (2026-12-24): each rare, or left before
// because it had grown. Every test here failed before its fix.
import { describe, expect, it } from "vitest";
import {
  A, B, activate, cast, checkStateBased, controller, counters, keywords, lands, named, nextTurn, ref, settle, spawn, table, toGraveyard,
  toHand, toLibrary, toStep, zone,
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

describe("Necromancy", () => {
  /** Bob's upkeep, alice with priority; a Grizzly Bears waits in his graveyard. */
  function bobsUpkeep(game: Game): ObjectId {
    const bears = toGraveyard(game, "Grizzly Bears", B);
    lands(game, "Swamp", 3);
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "upkeep" && s.priority.holder === A);
    return bears;
  }

  // Its ruling (2022-12-08): "The sacrifice occurs only if you cast it using its own ability. If you cast it using some other effect (for
  // example, if another effect allowed you to cast it as though it had flash), then it won't be sacrificed." Leyline of Anticipation is right.
  it("ruling: not sacrificed when another effect let it be cast as though it had flash (Elsha of the Infinite, off the library)", () => {
    const { game } = table();
    spawn(game, "Elsha of the Infinite"); // "… from the top of your library. If you cast a spell this way, you may cast it as though it had flash."
    const necromancy = toLibrary(game, "Necromancy");
    const bears = bobsUpkeep(game);
    cast(game, necromancy, { via: "library-top" });
    expect(controller(game, bears)).toBe(A);
    nextTurn(game);
    expect([zone(game, necromancy), zone(game, bears)]).toEqual(["battlefield", "battlefield"]); // both in graveyards today
  });

  it("the CONTROLLER OF THE PERMANENT IT BECOMES sacrifices it at the next cleanup step, whoever that is by then", () => {
    const { game } = table();
    const necromancy = toHand(game, "Necromancy");
    const bears = bobsUpkeep(game);
    cast(game, necromancy); // by its own flash
    expect(controller(game, bears)).toBe(A);
    // Bob takes it in his main phase; the cleanup step of this turn is the next one.
    toStep(game, "precombat-main", B);
    lands(game, "Island", 2, B);
    cast(game, toHand(game, "Steal Enchantment", B), { player: B, targets: [ref(necromancy)] });
    expect([zone(game, necromancy), controller(game, necromancy)]).toEqual(["battlefield", B]);
    nextTurn(game);
    // Sacrificed by bob, and the Bears by alice as it leaves: with nobody having taken it, it goes (aura-enchants-graveyard-card.test.ts).
    expect([zone(game, necromancy), zone(game, bears)]).toEqual(["graveyard", "graveyard"]);
  });
});
