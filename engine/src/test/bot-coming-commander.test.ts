/**
 * The swing back with a commander on its way out of the command zone
 * (`bot/combat-math.ts`'s `comingStatics`): what it does to the creatures its
 * controller already has, where the count used to read the battlefield alone.
 *
 * A kept live game, BHWWH turns 33-35 (2026-12-19): a Lathliss seat on 8 life
 * killed Felothar the Steadfast and read the four creatures left behind, none
 * with any power, as no threat. Felothar came back two turns later, and three
 * of them dealt 13.
 */
import { describe, expect, it } from "vitest";
import { opponentsLethalAlone, swingFrom } from "../bot/combat-math.js";
import { A, B, lands, spawn, table } from "./harness.js";

/** Alice's commander `name` in her command zone, `forests` lands to cast it
 * with, and two walls and a Ram out: 0/4 defender, 0/4 defender, 0/5. */
const walls = (name: string, forests: number) => {
  const { game } = table({ players: 4, life: 40, commanders: [name] });
  lands(game, "Forest", forests, A);
  spawn(game, "Wall of Omens", A);
  spawn(game, "Crashing Drawbridge", A);
  spawn(game, "Nyx-Fleece Ram", A);
  return game;
};
/** What alice's swing gets through to bob. */
const through = (game: ReturnType<typeof walls>): number => swingFrom(game.state, game.registry, B, A).damage;

describe("a commander in the command zone, in its controller's swing", () => {
  it("counts walls as Felothar would have them: damage by toughness, defenders attacking", () => {
    // {1}{W}{B}{G} on four lands: 4 + 4 + 5.
    expect(through(walls("Felothar the Steadfast", 4))).toBe(13);
  });

  it("counts nothing while the commander can't be paid for", () => {
    // Two lands and the turn's land drop are three mana.
    expect(through(walls("Felothar the Steadfast", 2))).toBe(0);
    // Cast once already, it costs six: five mana fall short, six don't.
    const taxed = walls("Felothar the Steadfast", 4);
    taxed.state.players[A]!.commanderCastCounts["Felothar the Steadfast"] = 1;
    expect(through(taxed)).toBe(0);
    const paid = walls("Felothar the Steadfast", 5);
    paid.state.players[A]!.commanderCastCounts["Felothar the Steadfast"] = 1;
    expect(through(paid)).toBe(13);
  });

  it("reads who the static covers: Arcades' defenders only, and Doran gives no leave to attack", () => {
    // Arcades, the Strategist: creatures with defender assign by toughness
    // and can attack. The Ram has no defender, and no power.
    expect(through(walls("Arcades, the Strategist", 4))).toBe(8);
    // Doran, the Siege Tower: every creature assigns by toughness, and a
    // defender still can't attack.
    expect(through(walls("Doran, the Siege Tower", 3))).toBe(5);
  });

  it("is a kill the count of one opponent now sees", () => {
    const game = walls("Felothar the Steadfast", 4);
    game.state.players[B]!.life = 8;
    // One blocker stops the Ram's 5; the walls' 8 are bob's life.
    spawn(game, "Hill Giant", B);
    expect(through(game)).toBe(8);
    expect(opponentsLethalAlone(game.state, game.registry, B)).toContain(A);
    // A second blocker, and he lives on 4.
    spawn(game, "Hill Giant", B);
    expect(opponentsLethalAlone(game.state, game.registry, B)).not.toContain(A);
  });

  it("leaves the count alone with the commander already out, or none to come", () => {
    const { game } = table({ players: 4, life: 40 });
    lands(game, "Forest", 4, A);
    spawn(game, "Wall of Omens", A);
    expect(swingFrom(game.state, game.registry, B, A).damage).toBe(0);
    // On the battlefield Felothar is read as every static is.
    spawn(game, "Felothar the Steadfast", A);
    expect(swingFrom(game.state, game.registry, B, A).damage).toBe(4 + 5);
  });
});
