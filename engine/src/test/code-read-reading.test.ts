/**
 * What a read of the whole code found on 2026-12-23 in how the bots read a
 * card: one question asked of it in several places, each of which knew some of
 * the ways a card can say it.
 */
import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { asksForAnswer } from "../bot/asks-answer.js";
import { readDeckPlan } from "../bot/deck-plan.js";
import { aimOffer } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS } from "../bot/evaluate.js";
import { worthLater } from "../bot/exiled-for-later.js";
import { isRemoval, playerFeatures, removalKinds } from "../bot/features.js";
import { EvalBotController } from "../bot/index.js";
import { aimedAt } from "../bot/interaction.js";
import { doublersOnLand } from "../bot/opens.js";
import { relevantXs } from "../bot/relevant-x.js";
import { castsWipe, sweepsOf } from "../bot/wipes.js";
import { textsOf } from "../cast-text.js";
import { HeuristicBotController } from "../controller.js";
import { readCard } from "../deck-reading.js";
import { effectWorth, pendingLibraryLoss } from "../effect-worth.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { scryAway } from "../scry-pick.js";
import { rulesTextName } from "../state.js";
import type { GameState } from "../state.js";
import { damageOnStack, leavingByOurStack, offerPolarities, stackEffectOf } from "../target-polarity.js";
import {
  A,
  afterLands,
  B,
  C,
  cast,
  checkStateBased,
  lands,
  pickModes,
  pickPermanents,
  pickTargets,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
} from "./harness.js";

type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
type CastAction = Extract<Action, { type: "cast-spell" }>;

/** The ways Alice may cast `card` now. */
const offersOf = (game: Game, card: ObjectId): CastOffer[] =>
  game.legalActions(A).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);

/** The one of them that is `way`: the kicked, the overloaded, a face's. */
function offerOf(game: Game, card: ObjectId, way: Partial<Pick<CastOffer, "face" | "kicked" | "overload">> = {}): CastOffer {
  const found = offersOf(game, card).filter((o) => o.kicked === way.kicked && o.overload === way.overload && (way.face === undefined || o.face === way.face));
  expect(found).toHaveLength(1);
  return found[0];
}

/** What v2 would aim the first slot of `offer` at first. */
function aimedFirst(game: Game, offer: LegalAction): string {
  const aimed = aimOffer(game.state, game.registry, A, offer);
  const first = aimed.kind === "cast-spell" ? aimed.targetOptions[0]?.[0] : undefined;
  return first?.kind === "object" ? game.state.objects[first.object].cardName : String(first?.player);
}

/** v1's rules for holding and turning down a cast, which it keeps to itself. */
class Asked extends HeuristicBotController {
  readonly untilAfterCombat = (state: GameState, offer: LegalAction): boolean => this.holdsWipeForCombat(state, offer);
  readonly forMain = (state: GameState, offer: LegalAction): boolean => this.holdsManaForMain(state, offer);
  readonly takesOurs = (state: GameState): boolean => this.ownWipeOnStack(state);
  readonly runsOut = (state: GameState, offer: LegalAction): boolean => this.runsLibraryOut(state, offer);
  readonly tooLittle = (state: GameState, offer: LegalAction, action: Action): boolean => this.removesTooLittle(state, offer, action);
  readonly needed = (state: GameState, offer: LegalAction): boolean => this.cyclesNeededLand(state, offer);
  readonly casts = (state: GameState, offer: CastOffer): Action => this.toCastSpell(state, offer);
  readonly forMore = (state: GameState, offer: LegalAction): boolean => this.holdsWipeForMore(state, offer);
  readonly keepsElder = (state: GameState, offer: LegalAction): boolean => this.holdsCreatureFetch(state, offer);
  readonly freeFetch = (state: GameState, source: ObjectId): boolean => this.isFreeFetch(state, source, 0);
  readonly forDanger = (state: GameState, offer: LegalAction): boolean => this.holdsOwnPhaseOut(state, offer);
  readonly notNow = (state: GameState, offer: LegalAction): boolean => this.wastedNow(state, offer);
}
const asked = (game: Game): Asked => new Asked(A, game.registry);

describe("a spell does what it says as it is cast", () => {
  const board = (theirs: readonly string[]): { readonly game: Game; readonly burst: ObjectId; readonly ids: readonly ObjectId[] } => {
    const { game } = table({ life: 40 });
    lands(game, "Mountain", 5);
    const ids = theirs.map((name) => spawn(game, name, B));
    return { game, burst: toHand(game, "Burst Lightning"), ids };
  };

  it("kicked, Burst Lightning's four is aimed at the 4/4 it kills (rule 702.33e)", () => {
    const { game, burst } = board(["Air Elemental", "Grizzly Bears"]);
    expect(aimedFirst(game, offerOf(game, burst))).toBe("Grizzly Bears");
    expect(aimedFirst(game, offerOf(game, burst, { kicked: true }))).toBe("Air Elemental");
  });

  it("kicked, it is four on its way", () => {
    const { game, burst, ids } = board(["Shivan Dragon"]);
    cast(game, burst, { targets: [ref(ids[0])], kicked: true, settle: false });
    expect(damageOnStack(game.state, game.registry).get(ids[0])).toBe(4);
  });

  it("kicked, it is held from a creature four damage kills that isn't worth the card", () => {
    // Read as two, it was burn that doesn't kill, which is the search's to judge.
    const { game, burst, ids } = board(["Hill Giant"]);
    for (let i = 0; i < 3; i += 1) toHand(game, "Hill Giant", B);
    const at = (kicked: boolean): boolean =>
      asked(game).tooLittle(game.state, offerOf(game, burst, kicked ? { kicked } : {}), {
        type: "cast-spell",
        player: A,
        card: burst,
        targets: [ref(ids[0])],
        ...(kicked ? { kicked } : {}),
      });
    expect(at(false)).toBe(false);
    expect(at(true)).toBe(true);
  });

  it("kicked, each of the targets it has then is aimed by what is done to it", () => {
    // Only the first was read, so the second permanent Rushing River returned
    // was the first on the table, Alice's own.
    const { game } = table({ life: 40 });
    lands(game, "Island", 4);
    const mine = spawn(game, "Craw Wurm");
    for (const name of ["Hill Giant", "Air Elemental"]) spawn(game, name, B);
    const river = offerOf(game, toHand(game, "Rushing River"), { kicked: true });
    expect(offerPolarities(game.registry, river)).toEqual(["harm", "harm"]);
    const action = asked(game).casts(game.state, river);
    expect(action.type === "cast-spell" && action.targets?.some((t) => t?.kind === "object" && t.object === mine)).toBe(false);
  });

  it("kicked, it draws the cards it says", () => {
    const { game } = table({ life: 40 });
    lands(game, "Island", 4);
    const dragon = spawn(game, "Shivan Dragon", B);
    const roil = toHand(game, "Into the Roil");
    const library = game.state.zones.perPlayer[A].library;
    library.splice(1);
    expect(asked(game).runsOut(game.state, offerOf(game, roil))).toBe(false);
    expect(asked(game).runsOut(game.state, offerOf(game, roil, { kicked: true }))).toBe(true);
    cast(game, roil, { targets: [ref(dragon)], kicked: true, settle: false });
    expect(pendingLibraryLoss(game.state, game.registry, A)).toBe(1);
  });

  it("kicked, a bounce that draws its card isn't kept from a small permanent", () => {
    const { game } = table({ life: 40 });
    lands(game, "Island", 4);
    const stone = spawn(game, "Mind Stone", B);
    const roil = toHand(game, "Into the Roil");
    const kept = (way: { kicked?: true }): boolean =>
      asked(game).tooLittle(game.state, offerOf(game, roil, way), { type: "cast-spell", player: A, card: roil, targets: [ref(stone)], ...way });
    expect([kept({}), kept({ kicked: true })]).toEqual([true, false]);
  });

  it("kicked, Perch Protection waits for a danger to our board, and its birds don't", () => {
    // Its gift is an extra turn for an opponent, and all we have phases out.
    const { game } = table({ life: 40 });
    lands(game, "Plains", 6);
    const perch = toHand(game, "Perch Protection");
    const waits = (way: { kicked?: true }): boolean => asked(game).forDanger(game.state, offerOf(game, perch, way));
    expect([waits({}), waits({ kicked: true })]).toEqual([false, true]);
  });

  it("an Adventure that mills our last cards isn't cast (rule 104.3c)", () => {
    const { game } = table({ life: 40 });
    lands(game, "Forest", 5);
    const manual = toHand(game, "Monster Manual");
    game.state.zones.perPlayer[A].library.splice(5);
    expect(asked(game).runsOut(game.state, offerOf(game, manual, { face: 1 }))).toBe(true);
    game.state.zones.perPlayer[A].library.push(...lands(game, "Forest", 1));
    expect(asked(game).runsOut(game.state, offerOf(game, manual, { face: 1 }))).toBe(false);
  });

  it("overloaded, an X spell is cast for the X that takes the most (rule 702.96a)", () => {
    const { game } = table({ life: 40 });
    lands(game, "Mountain", 12);
    for (let i = 0; i < 3; i += 1) spawn(game, "Grizzly Bears", B);
    const spasm = offerOf(game, toHand(game, "Street Spasm"), { overload: true });
    expect(relevantXs(game.state, game.registry, A, spasm, [])).toEqual([2]);
  });

  it.each([
    ["Status // Statue", "Shivan Dragon"],
    ["Wax // Wane", "Glorious Anthem"],
  ] as const)("one half of %s is a pump, and the other is cast for what it does", (name, at) => {
    // v2 looked the cast up by its card, found the pump first, and left the
    // removal in hand as a pump for an attack it wouldn't make.
    const { game } = table({ life: 40 });
    for (const land of ["Swamp", "Forest", "Plains"]) lands(game, land, 2);
    spawn(game, "Hill Giant", B);
    const target = spawn(game, at, B);
    toHand(game, name);
    expect(afterLands(game, new EvalBotController(A, game.registry))).toMatchObject({ type: "cast-spell", face: 2, targets: [ref(target)] });
  });

  it("a pump waits for the blocks, but for one whose card would go meanwhile", () => {
    const { game } = table({ life: 40 });
    for (const land of ["Mountain", "Plains"]) lands(game, land, 4);
    spawn(game, "Serra Angel");
    const waits = (name: string, way: Partial<CastOffer> = {}): boolean => asked(game).notNow(game.state, offerOf(game, toHand(game, name), way));
    // Rimrock Knight would be cast over its Boulder Rush, and Intervention for Integrity.
    expect([waits("Brute Strength"), waits("Rimrock Knight", { face: 1 }), waits("Integrity // Intervention", { face: 1 })]).toEqual([true, false, false]);
  });

  it("cleaved, it goes at the creature attacking us, though at another it would wait (rule 702.148a)", () => {
    const { game, b } = table({ life: 40 });
    for (const land of ["Mountain", "Plains"]) lands(game, land, 4);
    const dragon = spawn(game, "Shivan Dragon", B);
    spawn(game, "Craw Wurm", B);
    toHand(game, "Lantern Flare");
    b.declareAttackersFn = () => [{ attacker: dragon, defender: A }];
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "declare-attackers" && s.priority.holder === A);
    const answer = new EvalBotController(A, game.registry).act(game.controllerView(A));
    expect(answer).toMatchObject({ type: "cast-spell", overload: true, targets: [ref(dragon)] });
  });
});

describe("a board wipe is one however it is cast and whatever it does to the board", () => {
  /** Whom the cast of `name` the `way` says is aimed at. */
  const aimed = (name: string, way: Partial<CastAction> = {}): unknown => {
    const { game } = table({ players: 4 });
    return aimedAt(game.state, game.registry, A, { type: "cast-spell", player: A, card: toHand(game, name), targets: [], ...way });
  };

  it.each<readonly [string, Partial<CastAction>]>([
    ["Damnation", {}],
    ["Toxic Deluge", {}],
    ["Blasphemous Edict", {}],
    ["Black Sun's Zenith", {}],
    ["Single Combat", {}],
    ["Cyclonic Rift", { overload: true }],
    ["Damn", { overload: true }],
    ["Dusk // Dawn", { face: 1 }],
    ["Realm-Cloaked Giant", { face: 1 }],
    ["Austere Command", { modes: [0, 1] }],
  ])("%s %o is aimed at everyone, and scored on the board it takes the most from", (name, way) => {
    expect(aimed(name, way)).toBe("all");
  });

  it.each<readonly [string, Partial<CastAction>]>([
    ["Overrun", {}],
    ["Dusk // Dawn", { face: 2 }],
    ["Realm-Cloaked Giant", { face: 0 }],
    ["Rakdos Charm", { modes: [0] }],
  ])("%s %o isn't", (name, way) => {
    expect(aimed(name, way)).toBeNull();
  });

  it("asked of a card, it is by any way it can be cast", () => {
    const { registry } = table().game;
    const wipes = ["Toxic Deluge", "Cyclonic Rift", "Damn", "Dusk // Dawn", "Realm-Cloaked Giant", "Single Combat", "Balance", "Austere Command"];
    expect(wipes.filter((name) => !castsWipe(registry, name))).toEqual([]);
    expect(["Overrun", "Lightning Bolt", "Diabolic Edict", "Craw Wurm", "Forest"].filter((name) => castsWipe(registry, name))).toEqual([]);
  });

  it("Dusk waits for our attackers to have attacked, as Wrath of God does", () => {
    const { game } = table({ life: 40 });
    lands(game, "Plains", 4);
    spawn(game, "Craw Wurm");
    const dusk = toHand(game, "Dusk // Dawn");
    expect(asked(game).untilAfterCombat(game.state, offerOf(game, dusk, { face: 1 }))).toBe(true);
  });

  it("fused with the half that phases our creatures out, one isn't kept as taking them", () => {
    const { game } = table({ life: 40 });
    for (const land of ["Mountain", "Plains"]) lands(game, land, 5);
    spawn(game, "Hill Giant");
    spawn(game, "Hill Giant", B);
    const falls = toHand(game, "Gallifrey Falls // No More");
    const kept = (face: number): boolean => asked(game).untilAfterCombat(game.state, offerOf(game, falls, { face })) || asked(game).forMore(game.state, offerOf(game, falls, { face }));
    expect([kept(1), kept(0)]).toEqual([true, false]);
  });

  it("our own overloaded Damn on the stack takes our creatures", () => {
    const { game } = table({ life: 40 });
    lands(game, "Plains", 4);
    spawn(game, "Yahenni, Undying Partisan");
    cast(game, toHand(game, "Damn"), { overload: true, settle: false });
    expect(asked(game).takesOurs(game.state)).toBe(true);
  });

  it("one hidden for later is little use in our own turn, whichever way it wipes", () => {
    const { game } = table();
    const worth = (name: string): number => worthLater(game.state, game.registry, toHand(game, name), "cast");
    // Four mana and three, a quarter of each.
    expect(worth("Damnation")).toBe(5 / 4);
    expect(worth("Toxic Deluge")).toBe(4 / 4);
    expect(worth("Austere Command")).toBe(7 / 4);
    // One that leaves our own board alone is worth all it saves; one that
    // takes attackers finds none of theirs in our own turn.
    expect(worth("Plague Wind")).toBe(10);
    expect(worth("Settle the Wreckage")).toBe(5 / 4);
  });

  /** Whether v1 takes `name` for nothing, with so many Hill Giants a side. */
  const takenFree = (name: string, land: string, ours: number, theirs: number): boolean => {
    const { game } = table({ life: 40 });
    lands(game, land, 8);
    for (let i = 0; i < ours; i += 1) spawn(game, "Hill Giant");
    for (let i = 0; i < theirs; i += 1) spawn(game, "Hill Giant", B);
    const card = toHand(game, name);
    const offer = { kind: "cast-now", source: card, cards: [card], casts: offersOf(game, card) };
    return new HeuristicBotController(A, game.registry).chooseCastNow(game.controllerView(A), offer as never) !== null;
  };

  it("a free one that takes more of ours than of theirs is turned down", () => {
    expect(takenFree("Languish", "Swamp", 1, 4)).toBe(true);
    expect(takenFree("Languish", "Swamp", 4, 1)).toBe(false);
  });

  it("but not one of our own creatures alone, or of the player's it is aimed at", () => {
    // As many creatures come back for the first; the second is two life each.
    expect(takenFree("Mass Polymorph", "Island", 2, 2)).toBe(true);
    expect(takenFree("Rain of Daggers", "Swamp", 1, 4)).toBe(true);
  });
});

describe("what the bots' screens count as removal", () => {
  const kinds = (name: string): string[] => {
    const { registry } = table().game;
    return [...removalKinds(textsOf(registry, name).map((text) => text.effect))].sort();
  };

  it("is whatever takes a target off its controller's board, by any text of the card", () => {
    // Dismember was no removal to the tools that log and judge it, nor any
    // half or Adventure, and only one of the four knew a fight.
    expect(kinds("Dismember")).toEqual(["modify-pt"]);
    expect(kinds("Prey Upon")).toEqual(["fight"]);
    expect(kinds("Chaos Warp")).toEqual(["shuffle-into-library"]);
    expect(kinds("Assault // Battery")).toEqual(["damage"]);
    expect(kinds("Brazen Borrower")).toEqual(["return-to-hand"]);
    expect(kinds("Into the Roil")).toEqual(["return-to-hand"]);
  });

  it("isn't what takes nothing it aims at", () => {
    for (const name of ["Giant Growth", "Accelerated Mutation", "Heat Shimmer", "Wrath of God", "Counterspell"]) expect(kinds(name), name).toEqual([]);
  });
});

describe("a sweep that goes with a target", () => {
  it("isn't held for a fuller board: Maelstrom Pulse is cast at the Dragon", () => {
    // Aimed at nothing yet it takes nobody's, and an empty board of ours is
    // no creature spared: read as Wrath of God, it was kept.
    const { game } = table({ life: 40, openingHandSize: 0 });
    for (const land of ["Swamp", "Swamp", "Forest", "Plains", "Plains"]) spawn(game, land);
    spawn(game, "Shivan Dragon", B);
    const [pulse, wrath] = ["Maelstrom Pulse", "Wrath of God"].map((name) => toHand(game, name));
    expect(asked(game).forMore(game.state, offerOf(game, wrath))).toBe(true);
    expect(asked(game).forMore(game.state, offerOf(game, pulse))).toBe(false);
  });
});

describe("a pump counted by an amount with a hyphen in its words", () => {
  it("lowers nothing: no removal, and no board wipe", () => {
    const { registry } = table().game;
    // "mana-value", "life-gained" and "returned-to-hand" had the minus.
    for (const name of ["Accelerated Mutation", "Fortifying Draught", "Plow Through Reito"]) expect(isRemoval(registry.get(name)), name).toBe(false);
    expect(sweepsOf(registry.get("Charge Across the Araba").effect)).toEqual([]);
    for (const name of ["Dismember", "Death Wind"]) expect(isRemoval(registry.get(name)), name).toBe(true);
    expect(sweepsOf(registry.get("Toxic Deluge").effect)).toHaveLength(1);
  });
});

describe("an opponent's spell on the stack", () => {
  /** Bob's `name`, cast `way` in answer to Alice's Ornithopter in her main phase. */
  const answered = (name: string, way: Partial<CastAction>, land: string, n: number): Game => {
    const { game } = table({ life: 40 });
    lands(game, land, n, B);
    lands(game, "Plains", 3);
    spawn(game, "Craw Wurm");
    const theirs = toHand(game, name, B);
    cast(game, toHand(game, "Ornithopter"), { settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, theirs, { ...way, player: B, settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    return game;
  };

  it("overloaded, asks for an answer from everyone it touches", () => {
    // Read as a bounce with no target it asked nothing of us, and Teferi's
    // Protection waited in hand for the main phase it was cast in.
    const game = answered("Cyclonic Rift", { overload: true }, "Island", 7);
    const rift = game.state.objects[game.state.zones.shared.stack.at(-1)!];
    expect(rift.overloaded).toBe(true);
    expect(asksForAnswer(game.state, game.registry, rift, A)).toBe(true);
    const protection = toHand(game, "Teferi's Protection");
    expect(asked(game).forMain(game.state, offerOf(game, protection))).toBe(false);
  });

  it("modal, asks only by the modes chosen", () => {
    const { registry } = table().game;
    const asks = (modes: readonly number[], targets: readonly PlayerId[]): boolean => {
      const { game } = table({ players: 3 });
      const charm = game.state.objects[toHand(game, "Boros Charm", B)];
      return asksForAnswer(game.state, registry, { ...charm, zone: "stack", chosenModes: modes, targets: targets.map(ref) }, A);
    };
    // Four damage to Carol, four to us, indestructible for his own.
    expect([asks([0], [C]), asks([0], [A]), asks([1], [])]).toEqual([false, true, false]);
  });
});

describe("what a thing on the stack will do", () => {
  it("is what a reflexive trigger carries, not its card's first ability (rule 603.12)", () => {
    const { game, a } = table({ life: 40 });
    const wurm = toGraveyard(game, "Craw Wurm");
    const butler = spawn(game, "Undead Butler");
    pickModes(a, 0);
    pickTargets(a, wurm);
    game.state.objects[butler].damageMarked = 2;
    checkStateBased(game);
    game.advanceUntil((s) => s.zones.shared.stack.some((id) => s.objects[id].reflexiveTrigger !== undefined));
    // "When you do, return target creature card" read as "mill three cards".
    expect(game.state.zones.shared.stack).toHaveLength(1);
    expect(pendingLibraryLoss(game.state, game.registry, A)).toBe(0);
  });

  it("and isn't told for an ability its card doesn't print: a cycling isn't the land's mana", () => {
    const { game } = table({ life: 40 });
    lands(game, "Forest", 1);
    game.dispatch({ type: "cycle", player: A, card: toHand(game, "Tranquil Thicket") });
    const [cycling] = game.state.zones.shared.stack;
    expect(stackEffectOf(game.registry, game.state.objects[cycling])).toBeUndefined();
  });

  /** Alice's removal waiting on the stack at Bob's Shivan Dragon, and where v2
   * and v1 aim the Murder cast after it, a Hill Giant beside it. */
  const second = (first: (game: Game, dragon: ObjectId, seat: ReturnType<typeof table>["a"]) => void): string[] => {
    const { game, a } = table({ life: 40 });
    const dragon = spawn(game, "Shivan Dragon", B);
    spawn(game, "Hill Giant", B);
    first(game, dragon, a);
    expect(game.state.zones.shared.stack.length).toBeGreaterThan(0);
    lands(game, "Swamp", 3);
    const offer = offerOf(game, toHand(game, "Murder"));
    const action = asked(game).casts(game.state, offer);
    const target = action.type === "cast-spell" ? action.targets?.[0] : undefined;
    return [aimedFirst(game, offer), target?.kind === "object" ? game.state.objects[target.object].cardName : "nobody"];
  };

  it("a Saga's chapter takes its target too", () => {
    const aims = second((game, dragon, a) => {
      pickTargets(a, dragon);
      lands(game, "Forest", 9);
      cast(game, toHand(game, "Summon: Bahamut"), { settle: false });
      game.advanceUntil((s) => s.zones.shared.stack.some((id) => s.objects[id].abilityKind === "chapter") && s.priority.holder === A);
    });
    expect(aims).toEqual(["Hill Giant", "Hill Giant"]);
  });

  it("a spell with several targets takes them all", () => {
    const { game } = table({ life: 40 });
    lands(game, "Swamp", 6);
    const taken = ["Hill Giant", "Serra Angel"].map((name) => spawn(game, name, B));
    cast(game, toHand(game, "Reckless Spite"), { targets: taken.map(ref), settle: false });
    expect([...leavingByOurStack(game.state, game.registry, A)]).toEqual(taken);
  });

  it("so does damage that kills it, and a bounce", () => {
    const bolted = second((game, dragon) => {
      lands(game, "Mountain", 5);
      game.state.objects[dragon].damageMarked = 1;
      cast(game, toHand(game, "Burst Lightning"), { targets: [ref(dragon)], kicked: true, settle: false });
    });
    expect(bolted).toEqual(["Hill Giant", "Hill Giant"]);
    const bounced = second((game, dragon) => {
      lands(game, "Island", 2);
      cast(game, toHand(game, "Cyclonic Rift"), { targets: [ref(dragon)], settle: false });
    });
    expect(bounced).toEqual(["Hill Giant", "Hill Giant"]);
  });
});

describe("a creature card taken from a graveyard and helped", () => {
  it("is the best there: Fated Return's gains indestructible as it comes", () => {
    const { game } = table({ life: 40 });
    lands(game, "Swamp", 7);
    for (const name of ["Grizzly Bears", "Shivan Dragon"]) toGraveyard(game, name, B);
    const offer = offerOf(game, toHand(game, "Fated Return"));
    expect(offerPolarities(game.registry, offer)).toEqual(["take"]);
    expect(aimedFirst(game, offer)).toBe("Shivan Dragon");
    const action = asked(game).casts(game.state, offer);
    const target = action.type === "cast-spell" ? action.targets?.[0] : undefined;
    expect(target?.kind === "object" && game.state.objects[target.object].cardName).toBe("Shivan Dragon");
  });
});

describe("what another player does by our effect is theirs", () => {
  const worth = (game: Game, effect: Parameters<typeof effectWorth>[0], targets: readonly PlayerId[] = [], that?: PlayerId): number =>
    effectWorth(effect, { state: game.state, me: A, controller: A, targets: targets.map(ref), triggerPlayer: that, cards: game.registry });

  it("Eumidian Wastewaker's defending player gives up a card of their own", () => {
    const { game } = table({ life: 40 });
    lands(game, "Swamp", 1);
    lands(game, "Swamp", 1, B);
    const { effect } = game.registry.get("Eumidian Wastewaker").triggered[0];
    const [ours, theirs] = effect?.kind === "sequence" ? effect.effects : [];
    expect(worth(game, ours, [], B)).toBe(-2);
    expect(worth(game, theirs, [], B)).toBe(2);
  });

  it("Wheel and Deal's seven cards are the opponent's, and so is the hand that goes for them", () => {
    const { game } = table({ life: 40 });
    const { effect } = game.registry.get("Wheel and Deal");
    // Seven for their seven, and the card we draw.
    expect(game.state.zones.perPlayer[B].hand).toHaveLength(7);
    expect(worth(game, effect, [B])).toBe(2);
    game.state.zones.perPlayer[B].hand = [];
    expect(worth(game, effect, [B])).toBe(-12);
  });

  it("v1 names the opponent it costs the most, not the first", () => {
    // Every opponent read as worth the same, so Bob gave up a token.
    const { game } = table({ players: 3, life: 40 });
    lands(game, "Swamp", 5);
    spawn(game, "Saproling Token");
    spawn(game, "Saproling Token", B);
    spawn(game, "Shivan Dragon", C);
    cast(game, toHand(game, "Infernal Offering"), { settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-modes");
    const asks = game.state.awaiting;
    const answer = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
    const chosen = answer.type === "choose-modes" && asks?.kind === "choose-modes" ? asks.modes[answer.modes[0]].effect : undefined;
    expect(chosen).toMatchObject({ kind: "about-player", player: C });
  });

  it("and a deck's payoffs are sized by what comes of an opponent not paying", () => {
    const { registry } = table().game;
    const first = (name: string) => readCard(registry.get(name), (token) => (registry.has(token) ? registry.get(token) : undefined)).wants[0];
    // "Return it to your hand unless target opponent pays 3 life": a card.
    expect(first("Athreos, God of Passage")).toMatchObject({ channel: "dies", size: 2 });
    // "Counter that spell unless you sacrifice a creature" is no gain, nor is
    // "unless that player pays {3}" of a spell of ours.
    for (const name of ["Blood Funnel", "Nether Void"]) expect(first(name), name).toMatchObject({ channel: "cast", size: 0, unpriced: true });
  });
});

describe("a card still in reach from the graveyard", () => {
  it.each([
    ["Deep Analysis", "flashback"],
    ["Nature's Rhythm", "harmonize"],
    ["Commit // Memory", "an aftermath half"],
    ["Tenacious Underdog", "its blitz cost"],
    ["Gravecrawler", "its own permission"],
    ["Reassembling Skeleton", "an ability"],
  ])("%s, by %s, counts there and is what a surveil puts there", (name) => {
    const { game } = table({ life: 40, openingHandSize: 0 });
    lands(game, "Swamp", 6);
    const castable = (): number => playerFeatures(game.state, game.registry, A, true, DEFAULT_WEIGHTS.landCap).graveyardCastable;
    const none = castable();
    toGraveyard(game, name);
    expect(castable()).toBe(none + 1);
    const top = toLibrary(game, name);
    expect(scryAway(game.state, game.registry, A, [top], "surveil")).toEqual([top]);
    expect(scryAway(game.state, game.registry, A, [top], "scry")).toEqual([]);
  });

  it("isn't one that only fills it", () => {
    const { game } = table({ life: 40, openingHandSize: 0 });
    lands(game, "Swamp", 6);
    const top = toLibrary(game, "Stitcher's Supplier");
    expect(scryAway(game.state, game.registry, A, [top], "surveil")).toEqual([]);
  });

  it("makes a graveyard deck of cards that unearth", () => {
    const { registry } = table().game;
    const fills = ["Stitcher's Supplier", "Undead Butler", "Aftermath Analyst", "Skull Prophet", "Blanchwood Prowler", "Glowspore Shaman"];
    const unearths = [
      "Dregscape Zombie",
      "Hellspark Elemental",
      "Extractor Demon",
      "Anathemancer",
      "Fatestitcher",
      "Hell's Thunder",
      "Cityscape Leveler",
      "Mishra's Research Desk",
    ];
    expect(readDeckPlan(registry, [...fills, ...unearths], [])?.ownWeights?.graveyard).toBeGreaterThan(0);
  });
});

describe("a permanent is what it is now, not its card's front", () => {
  it("a land played by a card's back is a land", () => {
    // Five out and the turn's Wastes in hand: six, one short of enough.
    const { game } = table({ life: 40, openingHandSize: 0 });
    lands(game, "Forest", 5);
    const cycling = toHand(game, "Tranquil Thicket");
    const offer = (): LegalAction => game.legalActions(A).find((o) => o.kind === "cycle" && o.card === cycling)!;
    expect(asked(game).needed(game.state, offer())).toBe(true);
    game.dispatch({ type: "play-land", player: A, card: toHand(game, "Kazandu Mammoth"), face: 1 });
    expect(asked(game).needed(game.state, offer())).toBe(false);
  });

  it("and has no landfall: Sakura-Tribe Elder is kept to block", () => {
    const { game } = table({ life: 40, openingHandSize: 0 });
    const elder = spawn(game, "Sakura-Tribe Elder");
    const kept = (): boolean => asked(game).keepsElder(game.state, game.legalActions(A).find((o) => o.kind === "activate-ability" && o.source === elder)!);
    game.dispatch({ type: "play-land", player: A, card: toHand(game, "Kazandu Mammoth"), face: 1 });
    expect(kept()).toBe(true);
    // The front has it.
    spawn(game, "Kazandu Mammoth");
    expect(kept()).toBe(false);
  });

  it("a land that is a copy of a fetch land is one", () => {
    const { game, a } = table({ life: 40, openingHandSize: 0 });
    const passage = spawn(game, "Fabled Passage", B);
    pickPermanents(a, passage);
    const vesuva = toHand(game, "Vesuva");
    game.dispatch({ type: "play-land", player: A, card: vesuva });
    settle(game);
    expect(rulesTextName(game.state.objects[vesuva])).toBe("Fabled Passage");
    expect(asked(game).freeFetch(game.state, vesuva)).toBe(true);
  });

  it("a copy of Tifa Lockhart is worth more before the land than after", () => {
    const { game } = table({ life: 40, openingHandSize: 0 });
    lands(game, "Island", 2);
    spawn(game, "Tifa Lockhart", B);
    const image = toHand(game, "Phantasmal Image");
    expect(doublersOnLand(game.state, game.registry, A)).toEqual([]);
    cast(game, image);
    expect(rulesTextName(game.state.objects[image])).toBe("Tifa Lockhart");
    expect(doublersOnLand(game.state, game.registry, A)).toHaveLength(1);
  });

  it("a copy of Young Pyromancer is a reason to cast our spells", () => {
    // v2 plays our own turn on in its rollouts while something of ours pays
    // off for casting (`castPayoff`), or the first cheap spell scores nothing.
    const playsOn = (copied: string): boolean => {
      const { game } = table({ life: 40, openingHandSize: 0 });
      lands(game, "Mountain", 3);
      lands(game, "Island", 2);
      spawn(game, copied, B);
      const image = toHand(game, "Phantasmal Image");
      cast(game, image);
      expect(rulesTextName(game.state.objects[image])).toBe(copied);
      toHand(game, "Lightning Bolt");
      const bot = new EvalBotController(A, game.registry);
      bot.act(game.controllerView(A));
      return (bot as unknown as { readonly decisionRollout: string }).decisionRollout === "acting";
    };
    expect(playsOn("Young Pyromancer")).toBe(true);
    expect(playsOn("Grizzly Bears")).toBe(false);
  });
});
