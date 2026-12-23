import { describe, expect, it } from "vitest";
import { crackback, isLethal } from "../bot/combat-math.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { invalidateComputedCache } from "../characteristics.js";
import { asPlayerId, type ObjectId } from "../primitives.js";
import { A, B, enter, table } from "./harness.js";
import type { Game } from "../game.js";

const C = asPlayerId("carol");
const swing = (game: Game): number => crackback(game.state, game.registry, A, 1).damage;

/**
 * The swing back as the bots count it (`crackback`), where it read too much
 * as coming: The Necrobloom's turn 40 in `bot:regret`'s games (2026-12-17)
 * refused a line that made twelve blockers as leaving it dead.
 */
describe("the swing back's damage", () => {
  it("has the blockers left over join against a trampler", () => {
    const { game } = table();
    enter(game, "Colossal Dreadmaw", B); // 6/6 trample
    enter(game, "Grizzly Bears", A);
    expect(swing(game)).toBe(4);
    enter(game, "Grizzly Bears", A);
    expect(swing(game)).toBe(2);
    enter(game, "Grizzly Bears", A);
    enter(game, "Grizzly Bears", A);
    expect(swing(game)).toBe(0);
  });

  it("counts 1 for each blocker of a trampler with deathtouch", () => {
    const { game } = table();
    const dreadmaw = enter(game, "Colossal Dreadmaw", B);
    game.state.objects[dreadmaw]!.modifiers.push({ power: 0, toughness: 0, keywords: ["deathtouch"], untilEndOfTurn: false });
    enter(game, "Grizzly Bears", A);
    expect(swing(game)).toBe(5);
    enter(game, "Grizzly Bears", A);
    expect(swing(game)).toBe(4);
  });

  it("leaves out what ends with our turn", () => {
    const { game } = table();
    const bears = enter(game, "Grizzly Bears", B);
    game.state.objects[bears]!.modifiers.push({ power: 5, toughness: 0, keywords: ["trample"], untilEndOfTurn: true });
    expect(swing(game)).toBe(2);
    // A pump that lasts past it is still there.
    game.state.objects[bears]!.modifiers.push({ power: 1, toughness: 0, keywords: [], untilEndOfTurn: false });
    expect(swing(game)).toBe(3);
  });

  it("leaves out a combat a permanent of ours can fog for nothing", () => {
    const { game } = table();
    enter(game, "Serra Angel", B);
    expect(swing(game)).toBe(4);
    enter(game, "Spore Frog", A);
    expect(swing(game)).toBe(0);
  });

  it("but only one, and not with a fog that costs mana", () => {
    const { game } = table({ players: 3 });
    enter(game, "Serra Angel", B);
    enter(game, "Wind Drake", C);
    enter(game, "Dawnstrider", A);
    expect(swing(game)).toBe(6);
    enter(game, "Spore Frog", A);
    expect(swing(game)).toBe(2);
  });

  it("kills no one whose life can't change or who can't lose, at any life", () => {
    const lethal = (guard: string | null): boolean => {
      const { game } = table();
      for (let i = 0; i < 4; i += 1) enter(game, "Serra Angel", B);
      if (guard !== null) enter(game, guard, A);
      game.state.players[A]!.life = 1;
      return isLethal(game.state, game.registry, A, crackback(game.state, game.registry, A, 1), -2);
    };
    expect(lethal("Grizzly Bears")).toBe(true);
    expect(lethal("Platinum Emperion")).toBe(false);
    expect(lethal("Platinum Angel")).toBe(false);
  });
});

describe("protection on a creature", () => {
  it("is worth more on the commander than on a smaller creature", () => {
    const { game } = table();
    const commander = enter(game, "Serra Angel", A);
    game.state.objects[commander]!.isCommander = true;
    const bears = enter(game, "Grizzly Bears", A);
    const worn = (id: ObjectId): number => {
      for (const each of [commander, bears]) game.state.objects[each]!.modifiers = [];
      game.state.objects[id]!.modifiers.push({ power: 0, toughness: 0, keywords: ["shroud"], untilEndOfTurn: false });
      invalidateComputedCache();
      return evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
    };
    expect(worn(commander)).toBeGreaterThan(worn(bears));
  });
});
