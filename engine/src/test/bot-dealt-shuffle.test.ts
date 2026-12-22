import { describe, expect, it } from "vitest";

import { withHiddenCards } from "../bot/determinize.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";
import { A, B, lands, registryOf, spawn, table, toHand, toLibrary } from "./harness.js";

/**
 * A library shuffled in a bot's look-ahead goes back into the order it was
 * dealt in (`deal-order.ts`), so a line that searches is weighed on the same
 * draws as one that doesn't.
 */
const libraryOf = (state: GameState): readonly ObjectId[] => state.zones.perPlayer[A].library;

/** `state` once Rampant Growth has found a land in it. */
function grown(game: Game, state: GameState, spell: ObjectId): GameState {
  const sim = Game.fromSnapshot(state, { registry: registryOf(game) });
  sim.dispatch({ type: "cast-spell", player: A, card: spell, targets: [] });
  sim.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone");
  const land = libraryOf(sim.state).find((id) => sim.state.objects[id].cardName === "Forest");
  sim.dispatch({ type: "choose-from-zone", player: A, chosen: land === undefined ? [] : [land] });
  return sim.state;
}

describe("a shuffle in a bot's look-ahead", () => {
  it("leaves the cards nobody has seen in the order they were dealt", () => {
    const { game } = table();
    for (const name of ["Shivan Dragon", "Opt", "Murder", "Grizzly Bears", "Forest", "Giant Growth"]) toLibrary(game, name);
    lands(game, "Forest", 2);
    const spell = toHand(game, "Rampant Growth");
    const dealt = withHiddenCards(game.state, registryOf(game), A);
    const after = libraryOf(grown(game, dealt, spell));
    expect(after).toHaveLength(libraryOf(dealt).length - 1);
    expect(after).toEqual(libraryOf(dealt).filter((id) => after.includes(id)));
  });

  it("loses the card we knew was on top", () => {
    const places = new Set<number>();
    const { game } = table();
    lands(game, "Forest", 2);
    const spell = toHand(game, "Rampant Growth");
    const top = toLibrary(game, "Shivan Dragon");
    for (let i = 0; i < 4; i += 1) {
      const dealt = withHiddenCards(game.state, registryOf(game), A, { ownLibraryDeal: i + 1 });
      const known = { ...dealt, zones: { ...dealt.zones, perPlayer: { ...dealt.zones.perPlayer, [A]: { ...dealt.zones.perPlayer[A], library: [top, ...libraryOf(dealt).filter((id) => id !== top)] } } } };
      places.add(libraryOf(grown(game, known, spell)).indexOf(top));
    }
    expect(places.size).toBeGreaterThan(1);
  });

  it("is not the game's own: that one is shuffled", () => {
    const { game } = table();
    lands(game, "Forest", 2);
    const spell = toHand(game, "Rampant Growth");
    expect(game.state.dealtBy).toBeUndefined();
    const before = [...libraryOf(game.state)];
    const after = libraryOf(grown(game, game.state, spell));
    expect(after).not.toEqual(before.filter((id) => after.includes(id)));
  });
});

describe("a free land", () => {
  // Weighed on another deal's draws than "no" was, it was declined for the
  // better card the shuffle had lost.
  it("is taken whatever the library holds", { timeout: 60_000 }, () => {
    const answers: string[] = [];
    for (let deal = 0; deal < 24; deal += 1) {
      const { game, a } = table({ players: 2, deck: "Forest", openingHandSize: 1 });
      // Another turn is another deal.
      game.state.turn.number += deal * 2;
      // It draws as it connects, and there is mana for what it draws.
      const magpie = spawn(game, "Thieving Magpie");
      game.state.objects[spawn(game, "Sword of the Animist")].attachedTo = magpie;
      lands(game, "Forest", 3);
      lands(game, "Mountain", 3);
      for (let n = 0; n < 40; n += 1) toLibrary(game, "Shivan Dragon");
      spawn(game, "Hill Giant", B);
      a.declareAttackersFn = () => [{ attacker: magpie, defender: B }];
      game.advanceUntil((s) => s.awaiting?.kind === "choose-modes");
      const answer = new EvalBotController(A, registryOf(game)).act(game.controllerView(A));
      answers.push(answer.type === "choose-modes" ? JSON.stringify(answer.modes) : answer.type);
    }
    expect(answers).toEqual(answers.map(() => "[0]"));
  });
});
