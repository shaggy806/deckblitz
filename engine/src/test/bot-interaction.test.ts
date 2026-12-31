/**
 * An interaction is scored on the opponent it hits (`bot/interaction.ts`,
 * `aimedOutcome` and `scoreOutcome` in `bot/evaluate.ts`; the bot audit's
 * Q4): what a counterspell, removal or a wipe takes from the player it was
 * aimed at counts in full, wherever that player stands.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, aimedOutcome, normalizeWeights, outcomeOf, scoreFeatures, scoreOutcome } from "../bot/evaluate.js";
import { aimedAt, aimedByLine, isTrade, tradedByLine } from "../bot/interaction.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const [A, B, C, D] = ["alice", "bob", "carol", "dave"].map(asPlayerId);
const registry = createDefaultRegistry();
const weights = normalizeWeights(DEFAULT_WEIGHTS);

/** Four players, carol ahead with two Craw Wurms, and `extra` on the
 * battlefield, each for the player named. */
function table(extra: readonly (readonly [string, typeof A])[] = []): Game {
  const game = Game.create({
    seed: 1,
    shuffle: false,
    registry,
    startingPlayer: A,
    decks: [A, B, C, D].map((player) => ({ player, cards: Array(40).fill("Forest") })),
  });
  game.advanceUntil((s) => s.turn.number === 1 && s.turn.step === "precombat-main" && s.priority.holder === A);
  for (const [name, player] of [["Craw Wurm", C], ["Craw Wurm", C], ...extra] as const) {
    game.debugSpawn(name, player, "battlefield", { summoningSick: false });
  }
  return game;
}

const outcome = (game: Game) => outcomeOf(game.state, registry, A, weights.landCap);
const of = (game: Game, player: typeof A) => {
  const o = outcome(game);
  return scoreFeatures(o.theirs[o.players!.indexOf(player)]!, weights);
};

describe("an interaction's score", () => {
  it("counts what a trailing player lost in full, where standings count a quarter", () => {
    const passed = table([["Craw Wurm", B]]);
    const after = table();
    const lost = of(passed, B) - of(after, B);
    expect(lost).toBeGreaterThan(5);
    // By standings bob is one of two players averaged at `otherOpponents`;
    // aimed at, he counts at `opponent`. (Our own score moves too, by the
    // Wurm no longer pointed at us, the same either way.)
    const plain = scoreOutcome(outcome(after), weights);
    const aimed = scoreOutcome(aimedOutcome(outcome(after), outcome(passed), [B]), weights);
    expect(aimed - plain).toBeCloseTo((weights.opponent - weights.otherOpponents / 2) * lost);
  });

  it("counts a share of it where a permanent of ours paid, and all of it with one opponent left", () => {
    const passed = table([["Craw Wurm", B]]);
    const after = table();
    const lost = of(passed, B) - of(after, B);
    const aimed = (traded: boolean, stood = passed): number =>
      scoreOutcome(aimedOutcome(outcome(after), outcome(stood), [B], traded), weights);
    expect(lost).toBeLessThan(12);
    expect(aimed(false) - aimed(true)).toBeCloseTo(weights.opponent * (1 - weights.trade) * lost);
    // Six points less at the most, whatever it takes.
    const bomb = table([["Blightsteel Colossus", B]]);
    expect(aimed(false, bomb) - aimed(true, bomb)).toBeCloseTo(weights.opponent * 6);
    const alone = (o: ReturnType<typeof outcome>): ReturnType<typeof outcome> => ({
      ...o,
      theirs: [o.theirs[o.players!.indexOf(B)]!],
      players: [B],
    });
    const duel = (traded: boolean): number =>
      scoreOutcome(aimedOutcome(alone(outcome(after)), alone(outcome(passed)), [B], traded), weights);
    expect(duel(true)).toBeCloseTo(duel(false));
  });

  it("is the plain score when the player aimed at lost nothing, or wasn't the one who did", () => {
    const passed = table([["Craw Wurm", B]]);
    const after = table();
    const plain = scoreOutcome(outcome(after), weights);
    expect(scoreOutcome(aimedOutcome(outcome(after), outcome(passed), [D]), weights)).toBeCloseTo(plain);
    expect(scoreOutcome(aimedOutcome(outcome(passed), outcome(passed), [B]), weights)).toBeCloseTo(
      scoreOutcome(outcome(passed), weights),
    );
  });

  it("counts one board in full for a wipe: the one it took the most from", () => {
    const passed = table([["Craw Wurm", B], ["Grizzly Bears", D]]);
    const after = table();
    const wurm = of(passed, B) - of(after, B);
    const bears = of(passed, D) - of(after, D);
    expect(wurm).toBeGreaterThan(bears);
    const aimed = scoreOutcome(aimedOutcome(outcome(after), outcome(passed), "all"), weights);
    expect(aimed - scoreOutcome(outcome(after), weights)).toBeCloseTo(
      (weights.opponent - weights.otherOpponents / 2) * wurm,
    );
  });
});

describe("whom an action is aimed at", () => {
  it("is the controller of an opponent's permanent it targets, and nobody for a player or our own", () => {
    const game = table();
    const wurm = game.state.zones.shared.battlefield.find((id) => game.state.objects[id]?.cardName === "Craw Wurm")!;
    const murder = game.debugSpawn("Murder", A, "hand");
    const bolt = game.debugSpawn("Lightning Bolt", A, "hand");
    const mine = game.debugSpawn("Grizzly Bears", A, "battlefield");
    const cast = (card: typeof murder, target: Parameters<typeof aimedAt>[3] extends infer _ ? unknown : never) =>
      ({ type: "cast-spell", player: A, card, targets: [target] }) as Parameters<typeof aimedAt>[3];
    expect(aimedAt(game.state, registry, A, cast(murder, { kind: "object", object: wurm }))).toEqual([C]);
    expect(aimedAt(game.state, registry, A, cast(bolt, { kind: "player", player: C }))).toBeNull();
    expect(aimedAt(game.state, registry, A, cast(murder, { kind: "object", object: mine }))).toBeNull();
  });

  it("is a trade when another permanent of ours pays, in a line only where that step is aimed", () => {
    const game = table();
    const outlet = game.debugSpawn("Goblin Bombardment", A, "battlefield");
    const mine = game.debugSpawn("Grizzly Bears", A, "battlefield");
    const wurm = game.state.zones.shared.battlefield.find((id) => game.state.objects[id]?.cardName === "Craw Wurm")!;
    const use = (target: object, sacrifice?: typeof mine) =>
      ({ type: "activate-ability", player: A, source: outlet, abilityIndex: 0, targets: [target], sacrifice }) as Parameters<typeof isTrade>[2];
    const atWurm = use({ kind: "object", object: wurm }, mine);
    const atFace = use({ kind: "player", player: C }, mine);
    const trade = (action: Parameters<typeof isTrade>[2]): boolean => isTrade(game.state, registry, action);
    expect(trade(atWurm)).toBe(true);
    expect(trade({ type: "pass-priority", player: A })).toBe(false);
    // One that sacrifices itself is no trade, and one that takes three asks
    // for them once it is activated.
    const source = (name: string) => ({ source: game.debugSpawn(name, A, "battlefield"), abilityIndex: 0 });
    const activate = { type: "activate-ability", player: A, targets: [{ kind: "object", object: wurm }] } as const;
    expect(trade({ ...activate, ...source("Mogg Fanatic") })).toBe(false);
    expect(trade({ ...activate, ...source("Teysa, Orzhov Scion") })).toBe(true);
    expect(tradedByLine(registry, A, ["combat", atWurm], [game.state, game.state])).toBe(true);
    expect(tradedByLine(registry, A, [atFace, "combat"], [game.state, game.state])).toBe(false);
  });

  it("is everyone for a wipe, and a line's steps together", () => {
    const game = table();
    const wrath = game.debugSpawn("Wrath of God", A, "hand");
    const signet = game.debugSpawn("Arcane Signet", A, "hand");
    const wipe = { type: "cast-spell", player: A, card: wrath } as const;
    const rock = { type: "cast-spell", player: A, card: signet } as const;
    expect(aimedAt(game.state, registry, A, wipe)).toBe("all");
    expect(aimedAt(game.state, registry, A, rock)).toBeNull();
    expect(aimedByLine(registry, A, [rock, "combat"], [game.state, game.state])).toBeNull();
    expect(aimedByLine(registry, A, [rock, wipe], [game.state, game.state])).toBe("all");
  });
});
