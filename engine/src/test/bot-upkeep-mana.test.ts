/**
 * A bot's own turn's mana isn't spent before its main phase
 * (`holdsManaForMain`) over something on the stack that asks nothing of it
 * (`bot/asks-answer.ts`), nor on one mode of a modal ability
 * (`bot/printed-ability.ts`). An opponent's untargeted trigger is the gate's
 * Fountainport Fish scenario.
 */

import { expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { candidateActions } from "../bot/candidates.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { asPlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

class Asked extends EvalBotController {
  held(state: GameState, offer: LegalAction): boolean {
    return this.holdsManaForMain(state, offer);
  }
}

/** Alice's upkeep, her hand empty. */
function upkeep(): { game: Game; on: (name: string, player?: PlayerId) => ObjectId } {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })) });
  game.advanceUntil((s) => s.turn.number > 2 && s.turnOrder[s.turn.activePlayerIndex] === A && s.turn.step === "upkeep" && s.priority.holder === A);
  game.state.zones.perPlayer[A].hand = [];
  return { game, on: (name, player = A) => game.debugSpawn(name, player, "battlefield", { summoningSick: false }) };
}

/** Bob activates `source` (or casts it) in alice's upkeep, and she has
 * priority with it on the stack. */
function bobUses(game: Game, source: ObjectId): void {
  game.dispatch({ type: "pass-priority", player: A });
  const offer = game
    .legalActions(B)
    .find((o) => (o.kind === "activate-ability" && o.source === source && o.manaAbility !== true) || (o.kind === "cast-spell" && o.card === source));
  game.dispatch(candidateActions(offer!, B)[0]!);
  game.dispatch({ type: "pass-priority", player: B });
  expect([game.state.turn.step, game.state.priority.holder, game.state.zones.shared.stack.length]).toEqual(["upkeep", A, 1]);
}

const offers = (game: Game, id: ObjectId): LegalAction[] =>
  game
    .legalActions(A)
    .filter((o) => (o.kind === "activate-ability" && o.source === id && o.manaAbility !== true) || (o.kind === "cast-spell" && o.card === id));

const allHeld = (game: Game, id: ObjectId): boolean[] => {
  const bot = new Asked(A, registry);
  const held = offers(game, id).map((offer) => bot.held(game.state, offer));
  expect(held.length).toBeGreaterThan(0);
  return [...new Set(held)];
};

it("keeps the mana for the main phase while an opponent crews", () => {
  const { game, on } = upkeep();
  for (let i = 0; i < 3; i += 1) on("Plains");
  const fountainport = on("Fountainport");
  game.debugSpawn("Hero of Bladehold", A, "hand");
  const copter = on("Smuggler's Copter", B);
  on("Grizzly Bears", B);
  bobUses(game, copter);
  const action = new EvalBotController(A, registry).act(game.controllerView(A));
  expect(action.type === "activate-ability" && action.source === fountainport).toBe(false);
});

it("and while one looks for a creature, or draws", () => {
  const { game, on } = upkeep();
  for (let i = 0; i < 5; i += 1) on("Island");
  const urza = on("Urza, Lord High Artificer");
  const kinnan = on("Kinnan, Bonder Prodigy", B);
  for (let i = 0; i < 7; i += 1) on(i < 6 ? "Forest" : "Island", B);
  bobUses(game, kinnan);
  expect(allHeld(game, urza)).toEqual([true]);
});

it("but not over a sweep, nor something aimed at its own", () => {
  const sweep = upkeep();
  for (let i = 0; i < 5; i += 1) sweep.on("Island");
  const urza = sweep.on("Urza, Lord High Artificer");
  const disk = sweep.on("Nevinyrral's Disk", B);
  sweep.game.state.objects[disk]!.tapped = false;
  sweep.on("Wastes", B);
  bobUses(sweep.game, disk);
  expect(allHeld(sweep.game, urza)).toEqual([false]);

  const aimed = upkeep();
  for (let i = 0; i < 5; i += 1) aimed.on("Island");
  const own = aimed.on("Urza, Lord High Artificer");
  aimed.on("Mountain", B);
  const bolt = aimed.game.debugSpawn("Lightning Bolt", B, "hand");
  aimed.game.dispatch({ type: "pass-priority", player: A });
  aimed.game.dispatch({ type: "cast-spell", player: B, card: bolt, targets: [{ kind: "object", object: own }] });
  aimed.game.dispatch({ type: "pass-priority", player: B });
  expect(allHeld(aimed.game, own)).toEqual([false]);
});

it("and a counter to it is now or never", () => {
  const { game, on } = upkeep();
  on("Island");
  const stifle = game.debugSpawn("Stifle", A, "hand");
  const kinnan = on("Kinnan, Bonder Prodigy", B);
  for (let i = 0; i < 7; i += 1) on(i < 6 ? "Forest" : "Island", B);
  bobUses(game, kinnan);
  expect(allHeld(game, stifle)).toEqual([false]);
});

it("holds each mode of a modal ability", () => {
  // Breya gave up four of her six lands in her own upkeep for two -4/-4s, over
  // Padeem's trigger.
  const { game, on } = upkeep();
  for (let i = 0; i < 2; i += 1) on("Island");
  for (let i = 0; i < 4; i += 1) on("Seat of the Synod");
  const breya = on("Breya, Etherium Shaper");
  on("Grizzly Bears", B);
  expect(offers(game, breya)).toHaveLength(3);
  expect(allHeld(game, breya)).toEqual([true]);
});

/** Bob Murders one of alice's creatures in her upkeep, with a Herbal Poultice
 * to save it by and `held` in her hand. */
const savesACreature = (held: string): boolean => {
  const { game, on } = upkeep();
  for (const land of ["Mountain", "Plains", "Swamp"]) for (let i = 0; i < (land === "Plains" ? 3 : 2); i += 1) on(land);
  for (let i = 0; i < 3; i += 1) on("Swamp", B);
  const wurm = on("Grave Titan");
  const poultice = on("Herbal Poultice");
  on("Craw Wurm", B);
  game.debugSpawn(held, A, "hand");
  const murder = game.debugSpawn("Murder", B, "hand");
  game.dispatch({ type: "pass-priority", player: A });
  game.dispatch({ type: "cast-spell", player: B, card: murder, targets: [{ kind: "object", object: wurm }] });
  game.dispatch({ type: "pass-priority", player: B });
  expect([game.state.turn.step, game.state.priority.holder, game.state.zones.shared.stack.length]).toEqual(["upkeep", A, 1]);
  const action = new EvalBotController(A, registry).act(game.controllerView(A));
  return action.type === "activate-ability" && action.source === poultice;
};

// Caesar regenerated from a Beast Within, and Ruinous Ultimatum left in hand
// with three lands tapped (the hunt of 2026-12-24, a06 turn 28).
it("lets a creature go when saving it costs the main phase's winning spell", () => {
  expect(savesACreature("Ruinous Ultimatum")).toBe(false);
});

it("saves it when nothing in hand wants the mana", () => {
  expect(savesACreature("Divination")).toBe(true);
});
