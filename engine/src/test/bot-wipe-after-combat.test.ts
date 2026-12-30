import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, C, lands, spawn, table, toHand } from "./harness.js";

/**
 * A wipe that takes creatures of ours able to attack waits for the second main
 * phase, and until then nothing knew it was coming: the creatures it would take
 * stayed home for fear of the ones it would also take, and removal went at
 * those (kept games BWGSE-1 turn 25, CD82Z-2 turn 37 and E8TXS-1 turn 26,
 * 2026-12-28: 6, 46 and 23 points of win chance).
 */
const played = (
  hand: readonly string[],
  plains: number,
  life = 12,
  mine: readonly string[] = ["Grizzly Bears", "Grizzly Bears"],
  Bot: typeof EvalBotController | typeof HeuristicBotController = EvalBotController,
): { readonly game: Game; readonly did: readonly string[] } => {
  const { game } = table({ life: 40, players: 3 });
  const own = game.state.zones.perPlayer[A];
  for (const id of own.hand) game.state.objects[id]!.zone = "library";
  own.library.push(...own.hand);
  own.hand.length = 0;
  game.state.players[A].life = life;
  lands(game, "Plains", plains);
  for (const name of mine) spawn(game, name);
  for (const name of ["Craw Wurm", "Craw Wurm", "Craw Wurm"]) spawn(game, name, B);
  for (const name of hand) toHand(game, name);
  const bot = new Bot(A, game.registry);
  const did: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    game.advanceUntil((s) => s.result.over || s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
    if (game.state.result.over || game.state.turn.number > 1) break;
    const action = bot.act(game.controllerView(A));
    if (action.type === "cast-spell") did.push(game.state.objects[action.card]!.cardName);
    if (action.type === "activate-ability") did.push(game.state.objects[action.source]!.cardName);
    if (action.type === "declare-attackers") did.push(`attack ${action.attackers.map((d) => d.defender).join(" ")}`.trim());
    game.dispatch(action);
  }
  return { game, did };
};

describe("a wipe held for after combat", () => {
  it("has the creatures it will take attack first", () => {
    const { game, did } = played(["Wrath of God"], 4);
    expect(did).toEqual([`attack ${C} ${C}`, "Wrath of God"]);
    expect(game.state.players[C].life).toBe(36);
  });

  it("waits as an ability too", () => {
    const { did } = played([], 0, 12, ["Colossal Dreadmaw", "Elspeth, Sun's Champion"]);
    expect(did).toEqual([`attack ${C}`, "Elspeth, Sun's Champion"]);
  });

  it("leaves what it will take to it, not to removal", () => {
    // Dead to the Wurms as the board stands.
    const { did } = played(["Wrath of God", "Path to Exile"], 5, 6);
    expect(did).not.toContain("Path to Exile");
    expect(did).toContain("Wrath of God");
  });
});

/**
 * The quick bot held the wipe as well, and spent its mana on a creature in the
 * meantime: of 57 random moments where the search wanted a wipe, in games with
 * real decks, it did something else, and far worse, in 33 (2026-12-30).
 */
describe("a wipe the quick bot holds for after combat", () => {
  const quick = (hand: readonly string[], plains: number, life?: number, mine?: readonly string[]) =>
    played(hand, plains, life, mine, HeuristicBotController).did;

  it("has its mana kept, what it takes attacking first", () => {
    expect(quick(["Wrath of God", "Serra Angel"], 5)).toEqual([`attack ${C} ${C}`, "Wrath of God"]);
    // With mana for both, the creature comes after it.
    expect(quick(["Wrath of God", "Serra Angel"], 9)).toEqual([`attack ${C} ${C}`, "Wrath of God", "Serra Angel"]);
  });

  it("goes first where there is no attack to wait for", () => {
    expect(quick(["Wrath of God", "Serra Angel"], 5, 12, [])).toEqual(["Wrath of God"]);
  });

  it("keeps no mana where it isn't due, nor where it would take more of ours", () => {
    expect(quick(["Wrath of God", "Serra Angel"], 5, 60)).toContain("Serra Angel");
    expect(quick(["Wrath of God", "Serra Angel"], 5, 12, ["Colossal Dreadmaw", "Colossal Dreadmaw", "Colossal Dreadmaw", "Colossal Dreadmaw"])).toContain("Serra Angel");
  });

  it("keeps the creatures that pay for it home", () => {
    expect(quick(["Wrath of God", "Serra Angel"], 3, 12, ["Avacyn's Pilgrim", "Grizzly Bears"])).toEqual([`attack ${C}`, "Wrath of God"]);
  });
});
