/**
 * Faults a check of the most played cards found in whose something is: players
 * who have left the game (rule 800.4a), and who "you" and "your hand" are
 * (rules 109.5, 113.8, 402.1).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, activate, B, C, counters, lands, nextTurn, pt, settle, spawn, table, toHand, toStep, zone } from "./harness.js";

// What a player who has left the game owns left with them (rule 800.4a). The
// engine leaves their permanents on the battlefield's list, to be seen, so a
// scan of it has to pass over them, as `matchesFilter` does.
describe("the permanents of a player who has left the game (rule 800.4a)", () => {
  /** What the proliferate question offers `seat` as `ask` raises it. */
  const offeredToProliferate = (seat: ReturnType<typeof table>["a"], ask: () => void): string[] => {
    const offered: string[] = [];
    seat.chooseProliferateFn = (_view, eligible) => {
      for (const t of eligible) offered.push(t.kind === "player" ? t.player : t.kind === "object" ? t.object : "");
      return eligible;
    };
    ask();
    return offered;
  };

  it("can't be chosen to proliferate: Cankerbloom", () => {
    const { game, a } = table({ players: 3 });
    lands(game, "Wastes", 1);
    const bloom = spawn(game, "Cankerbloom");
    const [bobs, carols] = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", C)];
    for (const id of [bobs, carols]) game.state.objects[id].counters["+1/+1"] = 1;
    game.concede(C);
    expect(offeredToProliferate(a, () => activate(game, bloom, 0, { modes: [2] }))).toEqual([bobs]);
    expect([counters(game, bobs), counters(game, carols)]).toEqual([2, 1]);
  });

  it("ask nothing where only they have counters, and set off no All Will Be One: Karn's Bastion", () => {
    const { game, a } = table({ players: 4 });
    const bastion = spawn(game, "Karn's Bastion");
    lands(game, "Wastes", 4);
    spawn(game, "All Will Be One");
    const carols = [spawn(game, "Grizzly Bears", C), spawn(game, "Karn, the Great Creator", C)];
    game.state.objects[carols[0]].counters["+1/+1"] = 1;
    game.concede(C);
    expect(offeredToProliferate(a, () => activate(game, bastion, 1))).toEqual([]);
    expect(carols.map((id) => Object.values(game.state.objects[id].counters))).toEqual([[1], [5]]);
  });

  it("are no part of the most common color among all permanents: Goham Djinn", () => {
    const { game } = table({ players: 3 });
    const djinn = spawn(game, "Goham Djinn");
    for (let i = 0; i < 2; i += 1) spawn(game, "Savannah Lions", C);
    expect(pt(game, djinn)).toEqual({ power: 5, toughness: 5 });
    game.concede(C);
    expect(pt(game, djinn)).toEqual({ power: 3, toughness: 3 });
  });

  it("and what counters they had cost Lumbering Megasloth nothing less", () => {
    const { game } = table({ players: 3 });
    game.state.objects[spawn(game, "Grizzly Bears", C)].counters["+1/+1"] = 5;
    game.state.players[C].counters.poison = 4;
    lands(game, "Forest", 5);
    const sloth = toHand(game, "Lumbering Megasloth");
    const offered = (): boolean => game.legalActions(A).some((o) => o.kind === "cast-spell" && o.card === sloth);
    expect(offered()).toBe(true);
    game.concede(C);
    expect(offered()).toBe(false);
  });

  it("have no effect to pay to ignore: Leonin Arbiter", () => {
    const { game } = table({ players: 3 });
    const arbiter = spawn(game, "Leonin Arbiter", C);
    lands(game, "Wastes", 2);
    const offered = (): number => game.legalActions(A).filter((o) => o.kind === "ignore-static-effect").length;
    expect(offered()).toBe(1);
    game.concede(C);
    expect(offered()).toBe(0);
    expect(game.canDispatch({ type: "ignore-static-effect", player: A, permanent: arbiter })).not.toBeNull();
  });

  it("aren't there to attack: a battle its protector still defends", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Grizzly Bears");
    const siege = spawn(game, "Invasion of Ikoria", C);
    game.state.objects[siege].protector = B;
    game.state.objects[siege].counters.defense = 6;
    toStep(game, "declare-attackers", A);
    const defenders = (): readonly string[] => game.legalActions(A).flatMap((o) => (o.kind === "declare-attackers" ? o.defenders : []));
    expect(defenders()).toEqual([B, C, siege]);
    game.concede(C);
    expect(defenders()).toEqual([B]);
  });

  it("don't turn over as day comes, nor ask their player whom to enchant: Curse of Leeches", () => {
    const { game } = table({ players: 4 });
    const turnTo = (value: "day" | "night"): void => {
      game.debugApplyEffect(A, { kind: "day-night", value }, []);
      settle(game);
    };
    const curse = spawn(game, "Curse of Leeches", C);
    turnTo("night");
    expect(game.state.objects[curse].face).toBe(1);
    game.concede(C);
    turnTo("day");
    expect(game.state.dayNight).toBe("day");
    expect(game.state.awaiting).toBeNull();
    expect(game.state.objects[curse].face).toBe(1);
    nextTurn(game);
  });
});
