/**
 * Lightning Greaves gives the creature it is on shroud, which keeps our own
 * Equipment and Auras off it too (rule 702.18a): the Greaves go onto another
 * creature, the play is made, and they come back
 * (`EvalBotController.pastOurShroud`). Buster Sword went on Foundry Inspector
 * with the Greaves on Cloud, Midgar Mercenary (JNAZY-1 turn 11, 2026-12-28).
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, lands, registryOf, settle, spawn, table, toHand } from "./harness.js";

/** Alice's main phase, her hand empty: Serra Angel and Grizzly Bears, and
 * Bob's three Craw Wurms to block whatever walks. */
function board(landCount: number): { game: Game; angel: ObjectId; bears: ObjectId; greaves: ObjectId } {
  const { game } = table();
  const own = game.state.zones.perPlayer[A];
  for (const id of own.hand) game.state.objects[id]!.zone = "library";
  own.library.push(...own.hand);
  own.hand.length = 0;
  lands(game, "Plains", landCount);
  const angel = spawn(game, "Serra Angel");
  const bears = spawn(game, "Grizzly Bears");
  const greaves = spawn(game, "Lightning Greaves");
  for (let i = 0; i < 3; i += 1) spawn(game, "Craw Wurm", B);
  game.state.objects[greaves]!.attachedTo = angel;
  invalidateComputedCache();
  return { game, angel, bears, greaves };
}

/** Her main phase as the bot plays it, up to combat: what it did, by card. */
function mainPhase(game: Game): string[] {
  const bot = new EvalBotController(A, registryOf(game));
  const made: string[] = [];
  while (game.state.turn.step === "precombat-main" && made.length < 12) {
    const action = bot.act(game.controllerView(A));
    if (action.type !== "activate-ability" && action.type !== "cast-spell") break;
    const at = action.targets?.[0];
    made.push(
      `${game.state.objects[action.type === "cast-spell" ? action.card : action.source]!.cardName} on ${at?.kind === "object" ? game.state.objects[at.object]!.cardName : "nothing"}`,
    );
    game.dispatch(action);
    settle(game);
  }
  return made;
}

describe("our own shroud is moved out of the way and put back", () => {
  // The planner's lines start from the best few first moves, and with other
  // plays to make the Greaves going off alone isn't one of them.
  it("with other plays in reach (JNAZY-1 turn 11)", () => {
    const { game } = table({ life: 40 });
    const own = game.state.zones.perPlayer[A];
    for (const id of own.hand) game.state.objects[id]!.zone = "library";
    own.library.push(...own.hand);
    own.hand.length = 0;
    lands(game, "Plains", 4);
    spawn(game, "Reliquary Tower");
    const cloud = spawn(game, "Cloud, Midgar Mercenary");
    spawn(game, "Foundry Inspector");
    const sword = spawn(game, "Buster Sword");
    for (const worn of ["Umezawa's Jitte", "Lightning Greaves"]) game.state.objects[spawn(game, worn)]!.attachedTo = cloud;
    for (const card of ["Rebuff the Wicked", "Delivery Moogle", "Armored Skyhunter", "Search for Dagger"]) toHand(game, card);
    for (const card of ["Propaganda", "Trailblazer's Boots", "Inspiring Statuary"]) spawn(game, card, B);
    invalidateComputedCache();
    expect(mainPhase(game).slice(0, 3)).toEqual([
      "Lightning Greaves on Foundry Inspector",
      "Buster Sword on Cloud, Midgar Mercenary",
      "Lightning Greaves on Cloud, Midgar Mercenary",
    ]);
    expect(game.state.objects[sword]!.attachedTo).toBe(cloud);
  });

  it("for an Equipment", () => {
    const { game, angel, greaves } = board(1);
    const splitter = spawn(game, "Bonesplitter");
    expect(mainPhase(game).slice(0, 3)).toEqual([
      "Lightning Greaves on Grizzly Bears",
      "Bonesplitter on Serra Angel",
      "Lightning Greaves on Serra Angel",
    ]);
    expect(game.state.objects[splitter]!.attachedTo).toBe(angel);
    expect(game.state.objects[greaves]!.attachedTo).toBe(angel);
  });

  it("for an Aura from the hand", () => {
    const { game, angel, greaves } = board(1);
    const aura = toHand(game, "Ethereal Armor");
    mainPhase(game);
    expect(game.state.objects[aura]!.attachedTo).toBe(angel);
    expect(game.state.objects[greaves]!.attachedTo).toBe(angel);
  });

  it("but not with nothing to put on it", () => {
    const { game, angel, greaves } = board(1);
    expect(mainPhase(game)).toEqual([]);
    expect(game.state.objects[greaves]!.attachedTo).toBe(angel);
  });

  it("nor where the mana isn't there", () => {
    const { game, greaves, angel } = board(0);
    spawn(game, "Bonesplitter");
    mainPhase(game);
    expect(game.state.objects[greaves]!.attachedTo).toBe(angel);
  });
});
