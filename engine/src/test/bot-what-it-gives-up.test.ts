/**
 * What the quick bot pays with has a price. It is v2's stand-in for every
 * player in its look-aheads, and v2's own pick when a search runs out of time.
 * Three that had none, or a flat one, came up as cards that lost their own
 * player the game (`bot:strength`, 2026-12-29): a hand thrown away (One with
 * Nothing, cast with six cards in it), several permanents sacrificed at once
 * (Mondrak, Glory Dominus), and a good creature given for a small one (Goblin
 * Bombardment).
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import { HeuristicBotController, ScriptedController } from "../controller.js";
import { effectWorth } from "../effect-worth.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, lands, registryOf, spawn, table, toHand } from "./harness.js";

/** `player`'s hand emptied into the library, and `count` Craw Wurms dealt to it. */
function holding(game: Game, player: PlayerId, count: number): void {
  const zones = game.state.zones.perPlayer[player];
  for (const id of zones.hand) game.state.objects[id]!.zone = "library";
  zones.library.push(...zones.hand);
  zones.hand = [];
  for (let i = 0; i < count; i += 1) toHand(game, "Craw Wurm", player);
}

/** Alice's main phase, `mana` Swamps or Mountains to cast `spell` with, and so many other cards in each hand. */
function board(spell: string, land: string, mana: number, { mine, theirs }: { mine: number; theirs: number }): { game: Game; card: ObjectId } {
  const { game } = table({ life: 40 });
  holding(game, A, mine);
  holding(game, B, theirs);
  lands(game, land, mana);
  const card = toHand(game, spell);
  invalidateComputedCache();
  return { game, card };
}

/** What happens in the rest of the turn with Alice played by the quick bot. */
function played(game: Game): Game["events"] {
  const registry = registryOf(game);
  const after = Game.fromSnapshot(game.snapshot(), {
    registry,
    controllers: { [A]: new HeuristicBotController(A, registry), [B]: new ScriptedController(B) },
  });
  const before = after.events.length;
  after.advanceUntil((s) => s.turn.number > game.state.turn.number);
  return after.events.slice(before);
}

/** Whether Alice's quick bot casts `card` in the turn that follows. */
const casts = ({ game, card }: { game: Game; card: ObjectId }): boolean =>
  played(game).some((e) => e.type === "spell-cast" && e.object === card);

/** How many permanents it sacrifices in the turn, with these on each side. */
function sacrifices(mine: readonly string[], theirs: readonly string[], { mana = 0, life = 40 } = {}): number {
  const { game } = table({ life: 40 });
  holding(game, A, 0);
  holding(game, B, 0);
  lands(game, "Plains", mana);
  for (const name of mine) game.state.objects[spawn(game, name, A)]!.isToken = name.endsWith("Token");
  for (const name of theirs) spawn(game, name, B);
  game.state.players[B]!.life = life;
  invalidateComputedCache();
  return played(game).filter((e) => e.type === "permanent-sacrificed" && e.player === A).length;
}

describe("what a hand thrown away costs", () => {
  it("keeps One with Nothing back, whatever is in hand", () => {
    expect(casts(board("One with Nothing", "Swamp", 1, { mine: 5, theirs: 4 }))).toBe(false);
    expect(casts(board("One with Nothing", "Swamp", 1, { mine: 1, theirs: 4 }))).toBe(false);
  });

  it("casts a wheel when the others lose the cards, not when we do", () => {
    expect(casts(board("Wheel of Fortune", "Mountain", 3, { mine: 0, theirs: 6 }))).toBe(true);
    expect(casts(board("Wheel of Fortune", "Mountain", 3, { mine: 6, theirs: 0 }))).toBe(false);
  });

  it("counts a hand of its own as it is, and half of one it can't see where only some cards go", () => {
    const { game } = board("Craw Wurm", "Swamp", 1, { mine: 3, theirs: 4 });
    toHand(game, "Swamp");
    invalidateComputedCache();
    const worth = (effect: Parameters<typeof effectWorth>[0]): number =>
      effectWorth(effect, { state: game.state, me: A, controller: A, targets: [], cards: registryOf(game) });
    const creatures = { types: ["creature"] } as const;

    // Four Wurms and a Swamp in ours, four cards in theirs, two points a card.
    expect(worth({ kind: "discard-hand", who: "you" })).toBe(-10);
    expect(worth({ kind: "discard-hand", who: "you", filter: creatures })).toBe(-8);
    expect(worth({ kind: "discard-hand", who: "each-opponent" })).toBe(8);
    expect(worth({ kind: "discard-hand", who: "each-opponent", filter: creatures })).toBe(4);
  });
});

describe("what a permanent sacrificed costs", () => {
  it("gives a small creature for a better one, not a good one for a small one", () => {
    expect(sacrifices(["Goblin Bombardment", "Llanowar Elves"], ["Dark Confidant"])).toBe(1);
    expect(sacrifices(["Goblin Bombardment", "Oracle of Mul Daya"], ["Norin the Wary"])).toBe(0);
  });

  it("gives no creature for a point of damage, and all of them for the player", () => {
    const three = ["Goblin Bombardment", "Llanowar Elves", "Grizzly Bears", "Hill Giant"];
    expect(sacrifices(three, ["Craw Wurm"], { life: 40 })).toBe(0);
    expect(sacrifices(three, ["Craw Wurm"], { life: 3 })).toBe(3);
  });

  it("counts each of several", () => {
    // An indestructible counter for two creatures, which the ability said was free.
    expect(sacrifices(["Mondrak, Glory Dominus", "Grizzly Bears", "Grizzly Bears"], [], { mana: 3 })).toBe(0);
    // Two Foods for a card are still worth it.
    expect(sacrifices(["Savvy Hunter", "Food Token", "Food Token"], [])).toBe(2);
  });

  it("gives up all of them where that finishes a player", () => {
    const eleven = ["Bolas's Citadel", ...Array.from({ length: 10 }, () => "Grizzly Bears")];
    expect(sacrifices(eleven, ["Craw Wurm"], { life: 40 })).toBe(0);
    expect(sacrifices(eleven, ["Craw Wurm"], { life: 10 })).toBe(10);
  });
});
