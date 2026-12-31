/**
 * v1 and what guards its creatures for a turn (`bot/guards.ts`): Heroic
 * Intervention, Selfless Spirit. v1 is the quick bot, and every seat's part in
 * the live bot's look-aheads; the live bot is asked the same.
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { PlayingRolloutController } from "../bot/simulate.js";
import type { PlayerController } from "../controller.js";
import type { CardRegistry } from "../cards.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { TargetRef } from "../target.js";
import { A, B, table } from "./harness.js";

type Bot = new (player: PlayerId, registry: CardRegistry) => PlayerController;
const BOTS: readonly (readonly [string, Bot])[] = [["v1", PlayingRolloutController], ["the live bot", EvalBotController]];

interface Board {
  readonly game: Game;
  /** The card asked about. */
  readonly guard: ObjectId;
  readonly angel: ObjectId;
  readonly giant: ObjectId;
  /** Bob's 6/4. */
  readonly wurm: ObjectId;
}

/** A Serra Angel, a Hill Giant and a Grizzly Bears for Alice with `name` in hand or
 * out, a Craw Wurm for Bob, lands for both, in `turnOf`'s main phase. */
function board(name: string, zone: "hand" | "battlefield", turnOf: PlayerId = A): Board {
  const { game } = table({ life: 40, players: 4 });
  for (const player of game.state.turnOrder) {
    const own = game.state.zones.perPlayer[player];
    for (const id of own.hand) game.state.objects[id]!.zone = "library";
    own.library.push(...own.hand);
    own.hand.length = 0;
  }
  for (const player of [A, B]) for (const land of ["Plains", "Plains", "Forest", "Forest", "Swamp", "Swamp", "Island", "Island"]) game.debugSpawn(land, player);
  const out = (card: string, player: PlayerId): ObjectId => game.debugSpawn(card, player, "battlefield", { summoningSick: false });
  const [angel, giant] = [out("Serra Angel", A), out("Hill Giant", A)];
  out("Grizzly Bears", A);
  const wurm = out("Craw Wurm", B);
  const guard = game.debugSpawn(name, A, zone, { summoningSick: false });
  if (turnOf !== A) game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === turnOf && s.turnOrder[s.turn.activePlayerIndex] === turnOf);
  return { game, guard, angel, giant, wurm };
}

/** Bob casts `name`, and Alice is asked. */
function answering(b: Board, name: string, targets: readonly TargetRef[] = []): Board {
  b.game.dispatch({ type: "cast-spell", player: B, card: b.game.debugSpawn(name, B, "hand"), targets: [...targets] } as Action);
  b.game.advanceUntil((s) => s.priority.holder === A);
  return b;
}

/** Alice attacks Bob with the Giant, and his Wurm blocks it. */
function blocked(b: Board): Board {
  b.game.advanceUntil((s) => s.awaiting?.kind === "attackers");
  b.game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: b.giant, defender: B }] });
  b.game.advanceUntil((s) => s.awaiting?.kind === "blockers");
  b.game.dispatch({ type: "declare-blockers", player: B, blocks: [{ blocker: b.wurm, attacker: b.giant }] });
  b.game.advanceUntil((s) => s.priority.holder === A);
  return b;
}

/** Whether `Bot` uses the guard, and on what. */
function uses({ game, guard }: Board, Bot: Bot): { readonly used: boolean; readonly on: ObjectId | undefined } {
  const action = new Bot(A, game.registry).act(game.controllerView(A)) as { readonly card?: ObjectId; readonly source?: ObjectId; readonly targets?: readonly (TargetRef | null)[] };
  const first = action.targets?.[0];
  return { used: (action.card ?? action.source) === guard, on: first?.kind === "object" ? first.object : undefined };
}

const GUARDS = [
  ["Heroic Intervention", "hand"],
  ["Selfless Spirit", "battlefield"],
  ["Selfless Savior", "battlefield"],
  ["Blacksmith's Skill", "hand"],
  ["Undying Evil", "hand"],
  ["Clever Concealment", "hand"],
] as const;

describe.each(BOTS)("what guards our creatures for the turn (%s)", (_who, Bot) => {
  it.each(GUARDS)("%s waits while none is in danger", (name, zone) => {
    expect(uses(board(name, zone), Bot).used, "a quiet main phase").toBe(false);
    expect(uses(answering(board(name, zone, B), "Divination"), Bot).used, "a spell that harms nothing").toBe(false);
  });

  it.each(GUARDS)("%s saves the creature a removal is aimed at", (name, zone) => {
    const b = board(name, zone, B);
    const { used, on } = uses(answering(b, "Doom Blade", [{ kind: "object", object: b.angel }]), Bot);
    expect(used).toBe(true);
    if (on !== undefined) expect(on).toBe(b.angel);
  });

  it.each(GUARDS)("%s saves what a wipe would take", (name, zone) => {
    expect(uses(answering(board(name, zone, B), "Damnation"), Bot).used).toBe(true);
  });
});

describe("v1's guards in a fight", () => {
  it("save the attacker that its blocker would kill, for less than it is worth", () => {
    const { used, on } = uses(blocked(board("Blacksmith's Skill", "hand")), PlayingRolloutController);
    expect(used).toBe(true);
    // The Giant, not the better creature that isn't fighting.
    expect(on).toBeDefined();
    expect(uses(blocked(board("Selfless Savior", "battlefield")), PlayingRolloutController).used).toBe(true);
  });

  it("stay out of one that takes nothing", () => {
    const b = board("Selfless Spirit", "battlefield");
    b.game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    b.game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: b.angel, defender: B }] });
    b.game.advanceUntil((s) => (s.turn.step === "declare-blockers" && s.priority.holder === A) || s.awaiting?.kind === "blockers");
    if (b.game.state.awaiting !== null) b.game.dispatch({ type: "declare-blockers", player: B, blocks: [] });
    b.game.advanceUntil((s) => s.priority.holder === A);
    expect(uses(b, PlayingRolloutController).used).toBe(false);
  });
});

describe("v1's guards and what isn't a removal or a Damnation", () => {
  /** Bob, his mana made up, casts `name`; whether Alice's guard answers. */
  const against = (guard: string, name: string, cast: Record<string, unknown> = {}): boolean => {
    const b = board(guard, "hand", B);
    for (let i = 0; i < 4; i += 1) b.game.debugSpawn("Swamp", B);
    b.game.dispatch({ type: "cast-spell", player: B, card: b.game.debugSpawn(name, B, "hand"), targets: [], ...cast } as Action);
    b.game.advanceUntil((s) => s.priority.holder === A);
    return uses(b, PlayingRolloutController).used;
  };

  it("phases out for a sweep that exiles, returns or shrinks, and does nothing else for one", () => {
    expect(against("Clever Concealment", "Evacuation")).toBe(true);
    expect(against("Clever Concealment", "Languish")).toBe(true);
    expect(against("Clever Concealment", "Cyclonic Rift", { overload: true })).toBe(true);
    expect(against("Heroic Intervention", "Evacuation")).toBe(false);
  });

  it("aren't aimed past a Flagbearer, which the engine would refuse", () => {
    const b = board("Undying Evil", "hand", B);
    b.game.debugSpawn("Standard Bearer", B);
    answering(b, "Doom Blade", [{ kind: "object", object: b.angel }]);
    const action = new PlayingRolloutController(A, b.game.registry).act(b.game.controllerView(A));
    expect(() => b.game.dispatch(action)).not.toThrow();
  });

  it("leave a loyalty ability alone, which can't wait", () => {
    const b = board("Basri Ket", "battlefield");
    b.game.state.objects[b.guard]!.counters = { loyalty: 3 };
    const action = new PlayingRolloutController(A, b.game.registry).act(b.game.controllerView(A));
    expect(action).toMatchObject({ type: "activate-ability", source: b.guard, abilityIndex: 0 });
  });

  it("keep our life too, where that is what the spell is for", () => {
    const b = board("Flare of Fortitude", "hand", B);
    b.game.state.players[A].life = 6;
    b.game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    b.game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: b.wurm, defender: A }] });
    b.game.advanceUntil((s) => s.awaiting?.kind === "blockers");
    b.game.dispatch({ type: "declare-blockers", player: A, blocks: [] });
    b.game.advanceUntil((s) => s.priority.holder === A);
    expect(uses(b, PlayingRolloutController).used).toBe(true);
  });
});

describe("v1 and what untaps a land", () => {
  it("waits for one that is tapped", () => {
    const b = board("Arbor Elf", "battlefield");
    expect(uses(b, PlayingRolloutController).used).toBe(false);
    const forest = b.game.state.zones.shared.battlefield.find((id) => b.game.state.objects[id]!.cardName === "Forest" && b.game.state.objects[id]!.controller === A)!;
    b.game.state.objects[forest]!.tapped = true;
    expect(uses(b, PlayingRolloutController)).toEqual({ used: true, on: forest });
  });
});

describe("a legend that would be given up for nothing", () => {
  it("is kept by the live bot, whose look-ahead had v1 give him up", () => {
    // Every line it weighed had Hajar sacrificed by v1, for "+1/+0 and
    // indestructible", so it sacrificed him itself: an 8/8 under Jodah.
    const b = board("Hajar, Loyal Bodyguard", "battlefield");
    b.game.debugSpawn("Jodah, the Unifier", A, "battlefield", { summoningSick: false });
    b.game.debugSpawn("Surrak Dragonclaw", A, "hand");
    b.game.debugSpawn("Mountain", A);
    for (let i = 0; i < 6 && b.game.state.turn.step === "precombat-main"; i += 1) {
      const action = new EvalBotController(A, b.game.registry).act(b.game.controllerView(A)) as Action & { readonly source?: ObjectId };
      expect(action.type === "activate-ability" && action.source === b.guard).toBe(false);
      if (action.type === "pass-priority") break;
      b.game.dispatch(action);
      b.game.advanceUntil((s) => (s.priority.holder === A && s.zones.shared.stack.length === 0) || s.turn.step !== "precombat-main");
    }
  });
});
