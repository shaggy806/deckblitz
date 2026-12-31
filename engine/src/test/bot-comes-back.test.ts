/**
 * A commander something is already bringing back (rule 903.9a: its owner may
 * put it into the command zone, where the ability no longer finds it):
 * `comesBack` in `controller.ts`.
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { LightActingController } from "../bot/simulate.js";
import type { PlayerController } from "../controller.js";
import type { CardRegistry } from "../cards.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, table } from "./harness.js";

type Bot = new (player: PlayerId, registry: CardRegistry) => PlayerController;
const BOTS: readonly (readonly [string, Bot])[] = [["the quick bot", LightActingController], ["the live bot", EvalBotController]];

/** Alice's commander out on Bob's turn, lands for both, `beside` it. */
function board(beside: (game: Game, commander: ObjectId) => void = () => {}): { readonly game: Game; readonly commander: ObjectId } {
  const { game } = table({ life: 40, commanders: ["Teysa Karlov"] });
  game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === B && s.turnOrder[s.turn.activePlayerIndex] === B);
  for (const player of [A, B]) for (const land of ["Swamp", "Swamp", "Swamp", "Plains", "Plains"]) game.debugSpawn(land, player);
  const commander = game.state.zones.shared.command.find((id) => game.state.objects[id]!.cardName === "Teysa Karlov")!;
  game.state.zones.shared.command = game.state.zones.shared.command.filter((id) => id !== commander);
  Object.assign(game.state.objects[commander]!, { zone: "battlefield", controller: A, summoningSick: false });
  game.state.zones.shared.battlefield.push(commander);
  beside(game, commander);
  return { game, commander };
}

const cast = (game: Game, name: string, player: PlayerId, target: ObjectId): void => {
  const card = game.debugSpawn(name, player, "hand");
  game.dispatch({ type: "cast-spell", player, card, targets: [{ kind: "object", object: target }] } as Action);
};

/** Bob destroys it, Alice answering with `answer` if given: whether `Bot` puts it in the command zone. */
function toCommandZone(Bot: Bot, beside?: (game: Game, commander: ObjectId) => void, answer?: string): boolean {
  const { game, commander } = board(beside);
  cast(game, "Infernal Grasp", B, commander);
  game.advanceUntil((s) => s.priority.holder === A);
  if (answer !== undefined) cast(game, answer, A, commander);
  game.advanceUntil((s) => s.awaiting?.kind === "commander-replacement");
  const action = new Bot(A, game.registry).act(game.controllerView(A));
  if (action.type !== "commander-replacement") throw new Error(`answered ${action.type}`);
  return action.toCommandZone;
}

describe.each(BOTS)("a commander put into the graveyard (%s)", (_who, Bot) => {
  it("goes to the command zone", () => {
    expect(toCommandZone(Bot)).toBe(true);
  });

  it("stays where Kaya's Ghostform or Luminous Broodmoth returns it", () => {
    expect(toCommandZone(Bot, (game, commander) => (game.state.objects[game.debugSpawn("Kaya's Ghostform", A)]!.attachedTo = commander))).toBe(false);
    expect(toCommandZone(Bot, (game) => void game.debugSpawn("Luminous Broodmoth", A))).toBe(false);
  });

  it("stays for the Feign Death cast to save it", () => {
    expect(toCommandZone(Bot, undefined, "Feign Death")).toBe(false);
  });

  it("isn't left for a return that doesn't come", () => {
    // 903.9a asks once: left behind then, the commander is gone for the game.
    // "You may pay {4}. If you do, return that card": all but two lands tapped.
    expect(
      toCommandZone(Bot, (game) => {
        game.debugSpawn("Nim Deathmantle", A);
        game.state.zones.shared.battlefield.filter((id) => game.state.objects[id]!.controller === A && /Swamp|Plains/.test(game.state.objects[id]!.cardName)).slice(2).forEach((id) => (game.state.objects[id]!.tapped = true));
      }),
    ).toBe(true);
    // "Creature cards in graveyards and libraries can't enter the battlefield."
    expect(
      toCommandZone(Bot, (game, commander) => {
        game.state.objects[game.debugSpawn("Kaya's Ghostform", A)]!.attachedTo = commander;
        game.debugSpawn("Grafdigger's Cage", B);
      }),
    ).toBe(true);
    // Back face down, as a Forest.
    expect(toCommandZone(Bot, (game) => void game.debugSpawn("Yedora, Grave Gardener", A))).toBe(true);
  });

  it("isn't left where it dies as it returns, over and over", () => {
    // Solemnity keeps the flying counter off it, -4/-4 kills it again.
    const { game } = board((g) => {
      g.state.objects[g.debugSpawn("Luminous Broodmoth", A)]!.counters = { "+1/+1": 5 };
      g.debugSpawn("Solemnity", A);
      for (const name of ["Elesh Norn, Grand Cenobite", "Night of Souls' Betrayal", "Kaervek, the Spiteful"]) g.debugSpawn(name, B);
    });
    while (game.state.awaiting === null) game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
    const view = game.controllerView(A);
    const began = performance.now();
    expect(new Bot(A, game.registry).act(view)).toMatchObject({ type: "commander-replacement", toCommandZone: true });
    // Asked again in each look of its own it took half a minute, and 3 GB.
    expect(performance.now() - began).toBeLessThan(8000);
  });

  it("stays for one at the next end step", () => {
    // Marchesa, the Black Rose: a creature with a +1/+1 counter that dies.
    expect(
      toCommandZone(Bot, (game, commander) => {
        game.debugSpawn("Marchesa, the Black Rose", A);
        game.state.objects[commander]!.counters = { "+1/+1": 1 };
      }),
    ).toBe(false);
  });

  it("isn't left to another player's choice, nor to their side", () => {
    // "Return it to your hand unless target opponent pays 3 life."
    expect(toCommandZone(Bot, (game) => void game.debugSpawn("Athreos, God of Passage", A))).toBe(true);
    // "Whenever a creature an opponent controls dies, you may put it onto the battlefield under your control …"
    expect(toCommandZone(Bot, (game) => void game.debugSpawn("Grave Betrayal", B))).toBe(true);
  });
});

describe("Feign Death", () => {
  it("is cast to save our commander from a removal, now that it does", () => {
    const { game, commander } = board();
    const card = game.debugSpawn("Feign Death", A, "hand");
    cast(game, "Infernal Grasp", B, commander);
    game.advanceUntil((s) => s.priority.holder === A);
    expect(new EvalBotController(A, game.registry).act(game.controllerView(A))).toMatchObject({ type: "cast-spell", card });
  });
});
