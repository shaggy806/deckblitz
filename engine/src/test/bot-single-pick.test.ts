/**
 * One permanent that has to be chosen, among many: what a source of damage is
 * chosen for (Deflecting Palm), what a creature is taken for (Seize the
 * Spotlight), what an edict or a champion takes of ours. A search tries a
 * dozen answers, and they were listed least valuable first, after v1's own,
 * the first of our permanents: twelve of our lands were weighed as the source
 * of Ghalta's damage (kept games YGDD4-1 turn 53, 8WJ2A-1 turn 45, 2026-12-22).
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, C, cast, lands, nextTurn, spawn, table, toHand } from "./harness.js";

const nameOf = (game: Game, id: ObjectId | undefined): string | undefined => (id === undefined ? undefined : game.state.objects[id].cardName);

/** What `bot` picks for the choice the game waits on. */
function pick(game: Game, bot: "v1" | "v2"): string | undefined {
  const seat = bot === "v1" ? new HeuristicBotController(A, game.registry) : new EvalBotController(A, game.registry);
  const answer = seat.act(game.controllerView(A));
  if (answer.type !== "choose-permanents") throw new Error(`answered with ${answer.type}`);
  return nameOf(game, answer.permanents[0]);
}

/** Alice, with a dozen lands and more, casts Deflecting Palm as bob attacks
 * her with a Craw Wurm and carol with a Hill Giant; the game waits on the
 * source. */
function palm(attackers: boolean): Game {
  const { game } = table({ players: 3, deck: "Forest" });
  lands(game, "Mountain", 8);
  lands(game, "Plains", 8);
  for (let i = 0; i < 3; i += 1) spawn(game, "Sol Ring");
  spawn(game, "Craw Wurm", B);
  const giant = spawn(game, "Hill Giant", C);
  lands(game, "Forest", 4, B);
  if (attackers) game.state.objects[giant].attacking = A;
  const card = toHand(game, "Deflecting Palm");
  game.dispatch({ type: "cast-spell", player: A, card, targets: [] });
  game.advanceUntil((s) => s.awaiting !== null);
  expect(game.state.awaiting?.kind).toBe("choose-permanents");
  return game;
}

describe("a source of damage chosen for a shield", () => {
  it("is the creature attacking us, over a bigger one that isn't", () => {
    expect(pick(palm(true), "v1")).toBe("Hill Giant");
    expect(pick(palm(true), "v2")).toBe("Hill Giant");
  });

  it("is what could hit hardest where nothing attacks, never a land of ours", () => {
    expect(pick(palm(false), "v1")).toBe("Craw Wurm");
  });
});

describe("one permanent chosen for what follows", () => {
  it("is their best creature to take, past any number that are worth nothing", () => {
    const { game, a, b } = table({ players: 2, deck: "Mountain" });
    lands(game, "Mountain", 3);
    for (let i = 0; i < 14; i += 1) spawn(game, "Ornithopter", B);
    spawn(game, "Craw Wurm", B);
    b.chooseModesFn = () => [0]; // fame
    const picked: (string | undefined)[] = [];
    a.choosePermanentsFn = (_view, eligible) => {
      picked.push(pick(game, "v1"), pick(game, "v2"));
      return [eligible[0]!];
    };
    cast(game, toHand(game, "Seize the Spotlight"));
    expect(picked).toEqual(["Craw Wurm", "Craw Wurm"]);
  });

  it("is our least valuable creature to lose", () => {
    const { game, a } = table({ players: 2, deck: "Forest" });
    spawn(game, "Sunken Hope", B);
    for (const name of ["Craw Wurm", "Hill Giant", "Savannah Lions"]) spawn(game, name);
    let picked: string | undefined;
    a.choosePermanentsFn = (_view, eligible) => {
      picked ??= pick(game, "v1");
      return [eligible[0]!];
    };
    nextTurn(game);
    game.advanceUntil((s) => s.turn.step === "draw" && s.turnOrder[s.turn.activePlayerIndex] === A);
    expect(picked).toBe("Savannah Lions");
  });
});
