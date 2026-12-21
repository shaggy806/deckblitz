import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, C, cast, spawn, table } from "./harness.js";

/**
 * Answers v1 used to give by taking the first option listed, which v2's
 * search then kept (random-deck games, 2026-12-17).
 */
const answer = (game: Game) => new HeuristicBotController(A, game.registry).act(game.controllerView(A));
const named = (game: Game, ids: readonly string[]): string[] => ids.map((id) => game.state.objects[id as never]!.cardName);

function lands(game: Game, name: string, count: number): void {
  for (let i = 0; i < count; i += 1) spawn(game, name, A);
}

describe("answers that were the first option listed", () => {
  it("gives a sacrifice the basics before the lands of many colours", () => {
    const { game } = table({ life: 40 });
    // The basics first, so Sunpetal Grove enters untapped: a tapped land goes before any other.
    const basics = ["Plains", "Island", "Forest"].map((name) => spawn(game, name, A));
    const offered = [...["Command Tower", "Sunpetal Grove"].map((name) => spawn(game, name, A)), ...basics];
    const gone = new HeuristicBotController(A, game.registry).chooseSacrifices(game.controllerView(A), offered, 2);
    expect(named(game, gone)).not.toContain("Command Tower");
    expect(named(game, gone)).not.toContain("Sunpetal Grove");
  });

  it("votes for the opposing permanent most worth removing", () => {
    const { game } = table({ life: 40 });
    lands(game, "Plains", 3);
    spawn(game, "Llanowar Elves", B);
    spawn(game, "Craw Wurm", B);
    cast(game, game.debugSpawn("Council's Judgment", A, "hand"), { settle: false });
    game.advanceUntil((state) => state.awaiting !== null);
    expect(game.state.awaiting?.kind).toBe("choose-permanents");
    const vote = answer(game);
    if (vote.type !== "choose-permanents") throw new Error(vote.type);
    expect(named(game, vote.permanents)).toEqual(["Craw Wurm"]);
  });

  it("names the number most of the opponents' cards match", () => {
    const talion = (shown: readonly string[]): string => {
      const { game } = table({ life: 40 });
      lands(game, "Underground River", 4);
      for (const name of shown) spawn(game, name, B);
      cast(game, game.debugSpawn("Talion, the Kindly Lord", A, "hand"), { settle: false });
    game.advanceUntil((state) => state.awaiting !== null);
      const word = answer(game);
      if (word.type !== "choose-creature-type") throw new Error(word.type);
      return word.creatureType;
    };
    expect(talion([])).toBe("2");
    expect(talion(["Craw Wurm", "Craw Wurm"])).toBe("6");
  });

  /** The word each bot chooses as Alice's `card` enters. */
  const wordFor = (card: string, theirs: readonly string[], mine: readonly string[] = []): string[] =>
    (["v1", "v2"] as const).map((bot) => {
      const { game } = table({ life: 40 });
      for (const land of ["Swamp", "Mountain", "Plains", "Island"]) lands(game, land, 2);
      const host = mine.map((name) => spawn(game, name, A)).at(-1);
      for (const name of theirs) spawn(game, name, B);
      const targets = game.registry.get(card).targets.length > 0 && host !== undefined ? [{ kind: "object" as const, object: host }] : [];
      cast(game, game.debugSpawn(card, A, "hand"), { settle: false, targets });
      game.advanceUntil((state) => state.awaiting !== null);
      const seat = bot === "v1" ? new HeuristicBotController(A, game.registry) : new EvalBotController(A, game.registry, { maxSimulations: 30 });
      const word = seat.act(game.controllerView(A));
      return word.type === "choose-creature-type" ? word.creatureType : word.type;
    });

  it("names odd or even by what the quality then does", () => {
    // Hill Giant costs four, Serra Angel five.
    for (const card of ["Gollum, Riddle Master", "Lavabrink Venturer"]) {
      expect(wordFor(card, ["Hill Giant", "Hill Giant", "Serra Angel"]), card).toEqual(["even", "even"]);
      expect(wordFor(card, ["Hill Giant", "Serra Angel", "Serra Angel"]), card).toEqual(["odd", "odd"]);
      expect(wordFor(card, []), card).toEqual(["even", "even"]);
    }
    // Haste for the creatures of it, everyone's, and the rest enter tapped.
    expect(wordFor("Ashling's Prerogative", ["Serra Angel"], ["Hill Giant"])).toEqual(["even", "even"]);
    expect(wordFor("Ashling's Prerogative", ["Hill Giant"], ["Serra Angel"])).toEqual(["odd", "odd"]);
  });

  it("names a land type the opponents have", () => {
    expect(wordFor("Traveler's Cloak", ["Forest", "Forest", "Mountain"], ["Hill Giant"])).toEqual(["Forest", "Forest"]);
    // Shimmer phases ours out too: Alice has Mountains, and no Forest.
    expect(wordFor("Shimmer", ["Mountain", "Mountain", "Mountain", "Forest"])).toEqual(["Forest", "Forest"]);
  });

  it("puts the dearest permanents from hand onto the battlefield, not a land ahead of them", () => {
    for (const bot of ["v1", "v2"] as const) {
      // Turn 1's draw is a Wastes, first in hand; then three Craw Wurms.
      const { game } = table({ players: 3, openingHandSize: 0 });
      for (let i = 0; i < 3; i += 1) game.debugSpawn("Craw Wurm", A, "hand");
      lands(game, "Forest", 6);
      cast(game, game.debugSpawn("Selvala's Stampede", A, "hand"), { settle: false });
      // Three free votes: three permanent cards from hand.
      for (const voter of [A, B, C]) {
        game.advanceUntil((state) => state.awaiting !== null);
        expect(game.state.awaiting).toMatchObject({ kind: "choose-modes", player: voter });
        game.dispatch({ type: "choose-modes", player: voter, modes: [1] });
      }
      game.advanceUntil((state) => state.awaiting !== null);
      expect(game.state.awaiting?.kind).toBe("choose-from-zone");
      const controller = bot === "v1" ? new HeuristicBotController(A, game.registry) : new EvalBotController(A, game.registry);
      const put = controller.act(game.controllerView(A));
      if (put.type !== "choose-from-zone") throw new Error(put.type);
      expect(named(game, put.chosen), bot).toEqual(["Craw Wurm", "Craw Wurm", "Craw Wurm"]);
    }
  });

  it("makes the colour of mana its hand asks for", () => {
    const { game } = table({ life: 40 });
    spawn(game, "Lotus Cobra", A);
    game.debugSpawn("Grizzly Bears", A, "hand");
    const forest = game.debugSpawn("Forest", A, "hand");
    game.dispatch({ type: "play-land", player: A, card: forest });
    game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
    expect(game.state.awaiting?.kind).toBe("choose-modes");
    const mode = answer(game);
    if (mode.type !== "choose-modes") throw new Error(mode.type);
    const asked = game.state.awaiting;
    if (asked?.kind !== "choose-modes") throw new Error("not asked");
    expect(asked.modes[mode.modes[0]!]!.text).toBe("Add {G}.");
  });

  // Pirated Copy's "Masked Vandal with Kodama of the West Tree on the table"
  // (2026-12-17) was a legend of the bot's own, which the legend rule would
  // make it choose between (rule 704.5j): not the first listed by default.
  for (const [side, copied] of [
    [B, "Kodama of the West Tree"],
    [A, "Masked Vandal"],
  ] as const) {
    it(`copies ${copied} with Kodama of the West Tree ${side === A ? "its own" : "an opponent's"}`, () => {
      const { game } = table({ life: 40 });
      const vandal = spawn(game, "Masked Vandal", B);
      const kodama = spawn(game, "Kodama of the West Tree", side);
      const view = game.controllerView(A);
      for (const bot of [new HeuristicBotController(A, game.registry), new EvalBotController(A, game.registry)]) {
        const pick = bot.chooseCopy(view, vandal, [vandal, kodama]);
        expect(game.state.objects[pick as never]?.cardName).toBe(copied);
      }
    });
  }
});
