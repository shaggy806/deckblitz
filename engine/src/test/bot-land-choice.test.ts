/**
 * Which land the bot plays when it has a choice.
 *
 * Reported from a real game: a Selesnya bot laid two Plains and then could not
 * cast its own {G}{W} commander on turn two. The cause was that the land drop
 * was `options.find(...)` — the first land the enumeration listed — with no
 * notion of colour at all.
 *
 * Nothing downstream rescued it: v2 scores each land drop by simulating it,
 * but the evaluation has no colour-availability term, so every land scores
 * alike and the tie-break picks the first again. So this is v1's decision to
 * make, and v2/v3 inherit it.
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId } from "../primitives.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");

const newGame = (): Game =>
  Game.create({
    seed: 1,
    shuffle: false,
    rules: { maxLandsPerTurn: 99 },
    decks: [
      { player: A, cards: Array(40).fill("Swamp") },
      { player: B, cards: Array(40).fill("Swamp") },
    ],
  });

/** What the bot chooses to do right now. */
const decide = (game: Game, bot: HeuristicBotController = new HeuristicBotController(A, game.registry)) =>
  bot.act(game.controllerView(A));

const nameOf = (game: Game, id: ObjectId): string => game.state.objects[id].cardName;

describe("the bot's land choice", () => {
  it("plays the land whose colour its hand actually needs", () => {
    const game = newGame();
    // Hand: two Plains and a Forest, plus a {G}{W} spell to cast.
    game.debugSpawn("Plains", A, "hand");
    game.debugSpawn("Plains", A, "hand");
    game.debugSpawn("Forest", A, "hand");
    game.debugSpawn("Emmara, Soul of the Accord", A, "hand");
    // A Plains is already down, so white is covered and green is not.
    game.debugSpawn("Plains", A);
    game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === A);

    const action = decide(game);
    expect(action.type).toBe("play-land");
    if (action.type !== "play-land") return;
    // The bug laid a second Plains here, stranding the {G}{W} commander.
    expect(nameOf(game, action.card)).toBe("Forest");
  });

  it("does not chase a colour nothing in hand wants", () => {
    const game = newGame();
    game.debugSpawn("Island", A, "hand");
    game.debugSpawn("Forest", A, "hand");
    // Only a green card in hand, so the Island is worth nothing to it.
    game.debugSpawn("Llanowar Elves", A, "hand");
    game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === A);

    const action = decide(game);
    expect(action.type).toBe("play-land");
    if (action.type !== "play-land") return;
    expect(nameOf(game, action.card)).toBe("Forest");
  });

  // Reported from a live game: a bot played an Island with a Mountain in
  // hand, and so couldn't afford any spell in its hand, where the Mountain
  // would have let it cast one. Counting pips alone gets this wrong — the
  // Island adds a colour (blue) the hand wants and the Mountain doesn't — but
  // blue buys nothing this turn, and the second red casts Pyre Charger.
  const strandedRed = (): Game => {
    const game = newGame();
    game.state.zones.perPlayer[A].hand = [];
    game.debugSpawn("Island", A, "hand");
    game.debugSpawn("Mountain", A, "hand");
    game.debugSpawn("Pyre Charger", A, "hand");
    game.debugSpawn("Counterspell", A, "hand");
    game.debugSpawn("Mountain", A);
    game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === A);
    return game;
  };

  for (const [name, bot] of [
    ["v1", (game: Game) => new HeuristicBotController(A, game.registry)],
    // As the live rooms seat it (`server/src/room.ts`), bar the time budget.
    ["v2", (game: Game) => new EvalBotController(A, game.registry)],
  ] as const) {
    it(`${name} plays the land that lets it cast a spell this turn`, () => {
      const game = strandedRed();
      const action = decide(game, bot(game));
      expect(action.type).toBe("play-land");
      if (action.type !== "play-land") return;
      expect(nameOf(game, action.card)).toBe("Mountain");
    });
  }
});

// The land pick read this turn alone, so two lands that cast the same now
// were told apart by the order they were listed in (the user's question,
// 2026-12-11; `untappedEntryLapses`, `landMakesMana` in `controller.ts`).
describe("lands level this turn are told apart by the turns after it", () => {
  /** Alice's first main phase with exactly `hand`, listed in that order. */
  const holding = (hand: readonly string[]): Game => {
    const game = newGame();
    game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === A);
    game.state.zones.perPlayer[A].hand = [];
    for (const name of hand) game.debugSpawn(name, A, "hand");
    return game;
  };
  const played = (game: Game, bot: HeuristicBotController): string => {
    const action = decide(game, bot);
    return action.type === "play-land" ? nameOf(game, action.card) : action.type;
  };

  for (const [name, bot] of [
    ["v1", (game: Game) => new HeuristicBotController(A, game.registry)],
    ["v2", (game: Game) => new EvalBotController(A, game.registry)],
  ] as const) {
    for (const order of ["as listed", "reversed"] as const) {
      const inOrder = (hand: readonly string[]): readonly string[] => (order === "reversed" ? [...hand].reverse() : hand);

      it(`${name} plays a reveal land while the basic it reveals is in hand (${order})`, () => {
        // The Forest first, and the Snarl has nothing to reveal next turn.
        const game = holding(inOrder(["Forest", "Necroblossom Snarl", "Llanowar Elves", "Centaur Courser"]));
        expect(played(game, bot(game))).toBe("Necroblossom Snarl");
      });

      it(`${name} plays a fast land ahead of the lands that would make it the fourth (${order})`, () => {
        const game = holding(
          inOrder(["Forest", "Forest", "Forest", "Blooming Marsh", "Grizzly Bears", "Centaur Courser", "Rumbling Baloth"]),
        );
        expect(played(game, bot(game))).toBe("Blooming Marsh");
      });

      it(`${name} leaves a fast land its turn when the lands in hand can't make it the fourth (${order})`, () => {
        // Two other lands: the Marsh is the third at the latest, untapped
        // either way, so nothing lapses and the pick is the colours' again.
        const game = holding(inOrder(["Mountain", "Forest", "Blooming Marsh", "Shivan Dragon"]));
        const bot1 = bot(game);
        const view = game.controllerView(A);
        const marsh = view.legalActions().find((a) => a.kind === "play-land" && a.cardName === "Blooming Marsh");
        expect(marsh).toBeDefined();
        const lands = view.legalActions().filter((a) => a.kind === "play-land");
        // @ts-expect-error — a private read, asked directly: what's played here is the colour score's business.
        expect(bot1.untappedEntryLapses(game.state, marsh, lands)).toBe(false);
      });

      it(`${name} plays a land that makes mana before Dark Depths (${order})`, () => {
        const game = holding(
          inOrder(["Cavern of Souls", "Dark Depths", "Forest", "Guardian Gladewalker", "Return to Nature"]),
        );
        expect(played(game, bot(game))).not.toBe("Dark Depths");
      });
    }
  }

  it("a check land and a slow land never read as lapsing", () => {
    const game = holding(["Forest", "Plains", "Sunpetal Grove", "Deathcap Glade", "Swamp"]);
    game.debugSpawn("Forest", A);
    game.debugSpawn("Swamp", A);
    const bot = new HeuristicBotController(A, game.registry);
    const lands = game.controllerView(A).legalActions().filter((a) => a.kind === "play-land");
    for (const land of lands) {
      // @ts-expect-error — a private read, asked directly.
      expect(bot.untappedEntryLapses(game.state, land, lands)).toBe(false);
    }
  });
});
