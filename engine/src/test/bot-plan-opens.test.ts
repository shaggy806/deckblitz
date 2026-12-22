/**
 * What the planner looks at beside its best few lines, each from a turn a
 * person played better in the kept games (2026-12-22): a move worth only what
 * it opens (`TurnPlanHooks.opens`), the moves made before a land that doubles
 * something (`beforeTheLand`), and the draw a permanent just cast can make
 * (`toADraw`).
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { untapsNothing } from "../bot/opens.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";
import { A, hand, lands, ref, registryOf, spawn, table, toGraveyard, toHand } from "./harness.js";

/** `game` with nothing in A's hand but `cards`. */
function holding(game: Game, ...cards: readonly string[]): Game {
  for (const id of [...hand(game)]) game.debugMove(id, "library");
  for (const card of cards) toHand(game, card);
  return game;
}

/** What v2 does with A's turn, in words: the card each move is of, a land and
 * an activation marked. */
function turnOf(game: Game): string[] {
  const bot = new EvalBotController(A, registryOf(game));
  const turn = game.state.turn.number;
  const said: string[] = [];
  const name = (id: ObjectId): string => game.state.objects[id]?.cardName ?? id;
  const say = (action: Action): string | null => {
    if (action.type === "cast-spell") return name(action.card);
    if (action.type === "play-land") return `play ${name(action.card)}`;
    if (action.type !== "activate-ability") return null;
    const aimed = action.targets?.[0];
    return `use ${name(action.source)}${aimed?.kind === "object" ? ` on ${name(aimed.object)}` : ""}`;
  };
  const ours = (s: GameState): boolean => (s.awaiting !== null ? s.awaiting.player === A : s.priority.holder === A);
  for (let i = 0; i < 200 && !game.state.result.over && game.state.turn.number === turn; i += 1) {
    if (!ours(game.state)) {
      game.advanceUntil((s) => ours(s) || s.result.over || s.turn.number !== turn);
      continue;
    }
    const action = bot.act(game.controllerView(A));
    const words = say(action);
    if (words !== null) said.push(words);
    game.dispatch(action);
  }
  return said;
}

describe("a move worth only what it opens", () => {
  const board = (tapped: boolean): Game => {
    const { game } = table({ players: 2 });
    lands(game, "Mountain", 4);
    spawn(game, "Feldon of the Third Path", A, { tapped });
    spawn(game, "Thousand-Year Elixir");
    toGraveyard(game, "Craw Wurm");
    return holding(game);
  };

  it("untaps Feldon of the Third Path for a second token", () => {
    expect(turnOf(board(true))).toEqual(["use Thousand-Year Elixir on Feldon of the Third Path", "use Feldon of the Third Path on Craw Wurm"]);
  });

  it("isn't an untap of what isn't tapped, which is no move at all", () => {
    const game = board(false);
    const elixir = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].cardName === "Thousand-Year Elixir")!;
    const feldon = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].cardName === "Feldon of the Third Path")!;
    const registry = registryOf(game);
    const ability = registry.get("Thousand-Year Elixir").activated[0];
    const untap: Action = { type: "activate-ability", player: A, source: elixir, abilityIndex: 0, targets: [ref(feldon)] };
    expect(untapsNothing(game.state, registry, A, untap, ability)).toBe(true);
    game.state.objects[feldon].tapped = true;
    expect(untapsNothing(game.state, registry, A, untap, ability)).toBe(false);
  });

  it("is a move where the untap comes with a planeswalker's plus", () => {
    const { game } = table({ players: 2 });
    const teferi = spawn(game, "Teferi, Timebender");
    const bears = spawn(game, "Grizzly Bears");
    const registry = registryOf(game);
    const plus: Action = { type: "activate-ability", player: A, source: teferi, abilityIndex: 0, targets: [ref(bears)] };
    expect(untapsNothing(game.state, registry, A, plus, registry.get("Teferi, Timebender").activated[0])).toBe(false);
  });
});

describe("a land that doubles something", () => {
  it("comes after what there is to double", () => {
    const { game } = table({ players: 2 });
    lands(game, "Forest", 2);
    spawn(game, "Tifa Lockhart");
    spawn(game, "Bonesplitter");
    // 1 and 2 doubled is 6; 1 doubled and 2 is 4.
    expect(turnOf(holding(game, "Forest"))).toEqual(["use Bonesplitter on Tifa Lockhart", "play Forest"]);
  });
});

describe("a draw that comes after what it could change", () => {
  it("goes first, with the step it needs", () => {
    const { game } = table({ players: 2 });
    lands(game, "Mountain", 5);
    // Killed by the -1, it leaves a Spirit and two cards; it can't attack
    // first, which would be better still.
    spawn(game, "Doomed Traveler", A, { sick: true });
    const said = turnOf(holding(game, "Skullclamp", "Gray Ogre"));
    expect(said.slice(0, 2)).toEqual(["Skullclamp", "use Skullclamp on Doomed Traveler"]);
    expect(said).toContain("Gray Ogre");
  });
});
