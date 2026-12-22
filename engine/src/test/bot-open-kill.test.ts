/**
 * The play that opens a kill is looked for before any other (`bot/open-kill.ts`,
 * `EvalBotController.killOpened`): what gets an attacker past the blockers, what
 * takes a blocker away, and removal at the permanent that taxes or forbids the
 * attack, whatever else held it. On a crowded board the search has time for a
 * few moves, and the kill was not among them (kept game 745Q7-1 turn 28).
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { attackStoppers, killInReach, killsByAttack } from "../bot/open-kill.js";
import type { Game } from "../game.js";
import { A, B, C, lands, spawn, table, toHand } from "./harness.js";

/** Alice's move: the card, and what it is aimed at. */
function move(game: Game, simulations?: number): string {
  const bot = new EvalBotController(A, game.registry, simulations === undefined ? {} : { maxSimulations: simulations });
  const action = bot.act(game.controllerView(A));
  const nameOf = (id: string): string => game.state.objects[id as keyof typeof game.state.objects]?.cardName ?? id;
  if (action.type !== "cast-spell" && action.type !== "activate-ability") return action.type;
  const at = (action.targets ?? []).map((t) => (t?.kind === "object" ? nameOf(t.object) : (t?.player ?? "-"))).join(", ");
  return `${nameOf(action.type === "cast-spell" ? action.card : action.source)}${at === "" ? "" : ` → ${at}`}`;
}

/** Bob on `life` behind two Serra Angels, alice with a Craw Wurm, a hand of
 * creatures and the mana for one of them. */
function blocked(life: number): Game {
  const { game } = table({ players: 3, deck: "Forest" });
  for (let i = 0; i < 2; i += 1) spawn(game, "Serra Angel", B);
  game.state.players[B].life = life;
  spawn(game, "Craw Wurm");
  spawn(game, "Rogue's Passage");
  lands(game, "Forest", 4);
  game.state.zones.perPlayer[A].hand = [];
  for (const card of ["Grizzly Bears", "Elvish Mystic", "Llanowar Elves", "Centaur Courser", "Trained Armodon", "Alpine Grizzly"]) toHand(game, card);
  return game;
}

describe("the arithmetic", () => {
  it("counts the blockers, and the mana for an attack tax", () => {
    const { game } = table({ players: 3 });
    game.state.players[B].life = 12;
    game.state.players[C].life = 40;
    for (let i = 0; i < 2; i += 1) spawn(game, "Craw Wurm");
    lands(game, "Forest", 3);
    const read = () => [killsByAttack(game.state, game.registry, A), killInReach(game.state, game.registry, A)];
    expect(read()).toEqual([[B], true]);
    const prison = spawn(game, "Ghostly Prison", B);
    expect(read()).toEqual([[], true]);
    expect(attackStoppers(game.state, game.registry, A)).toEqual([prison]);
    lands(game, "Forest", 1);
    expect(read()).toEqual([[B], true]);
    spawn(game, "Grizzly Bears", B);
    expect(read()).toEqual([[], true]);
    game.state.players[B].life = 40;
    expect(read()).toEqual([[], false]);
  });
});

describe("the kill is looked for first", () => {
  it("with time for a move or two", () => {
    expect(move(blocked(6), 4)).toBe("Rogue's Passage → Craw Wurm");
  });

  it("and only where there is one", () => {
    expect(move(blocked(40), 4)).not.toContain("Rogue's Passage");
  });
});

describe("removal at what stops the attack", () => {
  const behind = (stopper: string, spell: string, life: number): string => {
    const { game } = table({ players: 2, deck: "Forest" });
    for (const name of [stopper, "Rhystic Study", "Smothering Tithe", "Sylvan Library", "Consecrated Sphinx", "Gilded Lotus"]) spawn(game, name, B);
    game.state.players[B].life = life;
    for (let i = 0; i < 4; i += 1) spawn(game, "Craw Wurm");
    lands(game, "Savannah", 3);
    game.state.zones.perPlayer[A].hand = [];
    toHand(game, spell);
    return move(game);
  };

  it("wins the game, though Beast Within waits for its target's turn", () => {
    // The Sphinx and the Beast it leaves behind stop two of the four Wurms.
    expect(behind("Ghostly Prison", "Beast Within", 11)).toBe("Beast Within → Ghostly Prison");
    expect(behind("Moat", "Beast Within", 11)).toBe("Beast Within → Moat");
  });

  it("and is no more than any other target without the kill", () => {
    expect(behind("Ghostly Prison", "Beast Within", 60)).toBe("pass-priority");
  });
});
