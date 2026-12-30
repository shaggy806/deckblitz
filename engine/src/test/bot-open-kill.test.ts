/**
 * The play that opens a kill is looked for before any other (`bot/open-kill.ts`,
 * `EvalBotController.killOpened`): what gets an attacker past the blockers, what
 * takes a blocker away, and removal at the permanent that taxes or forbids the
 * attack, whatever else held it. On a crowded board the search has time for a
 * few moves, and the kill was not among them (kept game 745Q7-1 turn 28).
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { attackStoppers, killInReach, killsByAttack, opensAttack } from "../bot/open-kill.js";
import type { Action } from "../actions.js";
import type { Game } from "../game.js";
import type { GameState } from "../state.js";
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

  it("counts one attacker under a Silent Arbiter", () => {
    const { game } = table({ players: 2 });
    game.state.players[B].life = 12;
    for (let i = 0; i < 2; i += 1) spawn(game, "Craw Wurm");
    expect(killsByAttack(game.state, game.registry, A)).toEqual([B]);
    spawn(game, "Silent Arbiter", A, { tapped: true });
    expect(killsByAttack(game.state, game.registry, A)).toEqual([]);
    game.state.players[B].life = 6;
    expect(killsByAttack(game.state, game.registry, A)).toEqual([B]);
  });
});

describe("a play that could open one", () => {
  it("is read by what it does: a spell's text, the modes it is cast with, what an Equipment gives", () => {
    const { game } = table({ players: 2 });
    const cast = (name: string, more: object = {}): number | null =>
      opensAttack(game.state, game.registry, { type: "cast-spell", player: A, card: toHand(game, name), targets: [], ...more });
    expect([cast("Overrun"), cast("Murder"), cast("Glorious Anthem"), cast("Herald of Secret Streams")]).toEqual([2, 1, 2, 0]);
    expect([cast("Divination"), cast("Sol Ring"), cast("Craw Wurm")]).toEqual([null, null, null]);
    // Exile a graveyard, destroy an artifact, a point from each creature.
    expect([0, 1, 2].map((mode) => cast("Rakdos Charm", { modes: [mode] }))).toEqual([1, 1, 1]);
    expect(cast("Akroma's Will", { modes: [0] })).toBe(0);
    const cloak = spawn(game, "Whispersilk Cloak");
    const equip = { type: "activate-ability", player: A, source: cloak, abilityIndex: 0, targets: [] } as const;
    expect(opensAttack(game.state, game.registry, equip)).toBe(0);
  });
});

describe("the kill is looked for first", () => {
  it("in two steps: an Equipment cast, then equipped", () => {
    const { game } = table({ players: 3, deck: "Forest" });
    for (let i = 0; i < 2; i += 1) spawn(game, "Serra Angel", B);
    game.state.players[B].life = 6;
    spawn(game, "Craw Wurm");
    lands(game, "Forest", 5);
    game.state.zones.perPlayer[A].hand = [];
    for (const card of ["Whispersilk Cloak", "Centaur Courser", "Trained Armodon", "Alpine Grizzly", "Gigantosaurus"]) toHand(game, card);
    expect(move(game, 6)).toBe("Whispersilk Cloak");
  });

  it("and made by the play itself", () => {
    const { game } = table({ players: 3, deck: "Forest" });
    for (let i = 0; i < 6; i += 1) spawn(game, "Grizzly Bears", B);
    game.state.players[B].life = 6;
    spawn(game, "Craw Wurm");
    lands(game, "Badlands", 2);
    game.state.zones.perPlayer[A].hand = [];
    toHand(game, "Rakdos Charm");
    const bot = new EvalBotController(A, game.registry, { maxSimulations: 5 });
    expect(bot.act(game.controllerView(A))).toMatchObject({ type: "cast-spell", modes: [2] });
  });

  it("with time for a move or two", () => {
    expect(move(blocked(6), 4)).toBe("Rogue's Passage → Craw Wurm");
  });

  it("and only where there is one", () => {
    expect(move(blocked(40), 4)).not.toContain("Rogue's Passage");
  });

  it("and weighed with what the mana left over does", () => {
    // Overrun kills bob and leaves ten of the fifteen for a Zenith of seven.
    // Scored with nothing cast after it, it lost to a Zenith for twelve (kept
    // game 8G96K-3 turn 37: 1 deal of 6 won that way, 6 of 6 the other).
    const { game } = table({ players: 3, deck: "Forest", life: 40 });
    game.state.players[B].life = 22;
    spawn(game, "Hill Giant", B);
    spawn(game, "Craw Wurm", C);
    for (let i = 0; i < 7; i += 1) spawn(game, "Grizzly Bears");
    lands(game, "Savannah", 15);
    game.state.zones.perPlayer[A].hand = [];
    toHand(game, "White Sun's Zenith");
    toHand(game, "Overrun");
    expect(move(game)).toBe("Overrun");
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

describe("a kill in two plays", () => {
  it("is its first play's worth no longer than the second is to come: nothing goes ahead of it", () => {
    // Read as the first play and no more, it had a payoff for casting spells
    // put ahead of it, and the mana for the second gone (`bot:own-scores` game
    // 3114 turn 26, 2026-12-30). What the kill is doesn't matter here.
    const { game } = table({ players: 4 });
    lands(game, "Island", 3);
    lands(game, "Mountain", 2);
    game.state.zones.perPlayer[A].hand = [];
    const divination = toHand(game, "Divination");
    toHand(game, "Young Pyromancer");
    const cast = (value?: number): string | undefined => {
      const bot = new EvalBotController(A, game.registry) as unknown as EvalBotController & {
        killOpened: (state: GameState, candidates: readonly Action[]) => object | null;
      };
      if (value !== undefined) {
        bot.killOpened = (_state, candidates) => ({ action: candidates.find((a) => a.type === "cast-spell" && a.card === divination), value });
      }
      const action = bot.act(game.controllerView(A));
      return action.type === "cast-spell" ? game.state.objects[action.card]?.cardName : action.type;
    };
    expect(cast()).toBe("Young Pyromancer");
    expect(cast(500)).toBe("Divination");
  });
});
