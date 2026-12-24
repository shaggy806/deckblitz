/**
 * Paying with creatures and artifacts (convoke, improvise) and the automatic
 * payment, as the check of the most played cards found them (2026-12-24): what
 * the cards and the rules let a player pay, the engine offers and takes.
 */
import { describe, expect, it } from "vitest";

import { convokeProofFor } from "../actions.js";
import type { LegalAction } from "../actions.js";
import { candidateActions } from "../bot/candidates.js";
import { decisionFor } from "../decisions/registry.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, activate, cast, enter, hand, keywords, lands, life, named, ref, settle, spawn, table, toGraveyard, toHand, toLibrary, zone } from "./harness.js";

type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;

/** The ways alice is offered to cast `card`. */
const offersOf = (game: Game, card: ObjectId): CastOffer[] =>
  game.legalActions(A).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);
const offered = (game: Game, card: ObjectId): boolean => offersOf(game, card).length > 0;
/** `names` on alice's battlefield, untapped, in this order. */
const board = (game: Game, ...names: readonly string[]): ObjectId[] => names.map((name) => {
  const id = spawn(game, name);
  game.state.objects[id].tapped = false;
  return id;
});
/** Whether alice may cast `card` with nothing on the battlefield but `names`, in this order. */
const castsOff = (names: readonly string[], card: string): boolean => {
  const { game } = table();
  board(game, ...names);
  return game.canDispatch({ type: "cast-spell", player: A, card: toHand(game, card), targets: [] }) === null;
};

/** Cast `card` as the page does when the player leaves alone what it shows: the
 * permanents the offer taps, named without what each pays. */
const castAsShown = (game: Game, card: ObjectId, targets: Parameters<typeof cast>[2] = {}): readonly ObjectId[] => {
  const x = targets.x;
  const offer = offersOf(game, card).find((o) => x === undefined || o.xCost === undefined || ((o.xCost.minX ?? 0) <= x && x <= o.xCost.maxX));
  if (offer?.convoke === undefined) throw new Error("no such offer");
  const taps = convokeProofFor(offer.convoke, x ?? 0).map((p) => p.creature);
  cast(game, card, { ...targets, ...(offer.via !== undefined ? { via: offer.via } : {}), convoke: taps.map((creature) => ({ creature })), settle: false });
  expect(zone(game, card)).toBe("stack");
  return taps;
};

describe("the automatic payment with lands and rocks that cost mana", () => {
  it("Skycloud Expanse: a Swamp, an Island and it cast a {W}{U}{B} spell, the Island paying its {1}", () => {
    expect(castsOff(["Island", "Swamp", "Skycloud Expanse"], "G'raha Tia, Scion Reborn")).toBe(true);
    expect(castsOff(["Swamp", "Island", "Skycloud Expanse"], "G'raha Tia, Scion Reborn")).toBe(true);
  });

  it("Darkwater Catacombs: a Mountain, Undercity Sewers and it cast a {U}{B}{R} spell, the Sewers paying its {1}", () => {
    expect(castsOff(["Island", "Mountain", "Darkwater Catacombs"], "Sedraxis Specter")).toBe(true);
    expect(castsOff(["Mountain", "Undercity Sewers", "Darkwater Catacombs"], "Sedraxis Specter")).toBe(true);
  });

  it("Darkwater Catacombs and Skycloud Expanse: with an Island they cast a {1}{W}{U} spell, one paying for the other", () => {
    // By hand: {U}, then {U}{B}, then {W}{U} and one more.
    const { game } = table();
    const [island, catacombs, expanse] = board(game, "Island", "Darkwater Catacombs", "Skycloud Expanse");
    const eagle = toHand(game, "Empyrean Eagle");
    const seen = offered(game, eagle);
    activate(game, island);
    activate(game, catacombs);
    activate(game, expanse);
    cast(game, eagle);
    expect(zone(game, eagle)).toBe("battlefield");
    expect(seen).toBe(true);
  });

  it("Castle Garenbrig: its {2}{G}{G} is paid with what another creature makes of one Elf's {G}, and casts a {6} creature", () => {
    // The Elves' {G} into Selvala for two of any color, those and two more into the Castle for six {G}.
    expect(castsOff(["Mind Stone", "Llanowar Elves", "Wastes", "Selvala, Heart of the Wilds", "Castle Garenbrig"], "Wurmcoil Engine")).toBe(true);
    expect(castsOff(["Llanowar Elves", "Wastes", "Selvala, Heart of the Wilds", "Castle Garenbrig"], "Wurmcoil Engine")).toBe(false);
  });

  it("leaves the land it can do without: {W}{U}{B} is three of a Mountain and three filter lands", () => {
    // The Mountain, or one of two Plains, into the Catacombs, their {U} into the Gate for {W}{U}.
    for (const names of [
      ["Darkwater Catacombs", "Mystic Gate", "Cascade Bluffs", "Mountain", "Shadowblood Ridge"],
      ["Plains", "Plains", "Darkwater Catacombs", "Mystic Gate"],
    ]) {
      const { game } = table();
      const lands = board(game, ...names);
      cast(game, toHand(game, "G'raha Tia, Scion Reborn"));
      expect(lands.filter((id) => game.state.objects[id].tapped), names.join(", ")).toHaveLength(3);
      expect(game.state.players[A].manaPool).toEqual([]);
    }
  });

  it("pays as it was planned: each converter after what pays for it, and nothing left over", () => {
    const spells: readonly (readonly [string, readonly string[]])[] = [
      ["Empyrean Eagle", ["Island", "Darkwater Catacombs", "Skycloud Expanse"]],
      ["G'raha Tia, Scion Reborn", ["Swamp", "Island", "Azorius Signet"]],
      // {R}{R}{U}: the Island through one Signet, that one's {R} through the other.
      ["Goblin Electromancer", ["Island", "Rakdos Signet", "Izzet Signet"]],
    ];
    for (const [spell, names] of spells) {
      const { game } = table();
      const sources = board(game, ...names);
      const card = toHand(game, spell);
      cast(game, card);
      expect(zone(game, card), spell).toBe("battlefield");
      expect(sources.filter((id) => game.state.objects[id].tapped).length, spell).toBeGreaterThanOrEqual(2);
      expect(game.state.players[A].manaPool.length, spell).toBeLessThanOrEqual(1);
    }
  });
});

describe("what is tapped toward the cost and what for its mana (rules 702.51a, 702.126a, 601.2g)", () => {
  const relics = (n: number): string[] => Array<string>(n).fill("Darksteel Relic");

  it("Kappa Cannoneer: an artifact that makes mana may be tapped for its mana while the others improvise", () => {
    // {5}{U}: the Island's {U}, Sol Ring's {C}{C}, three Relics improvising.
    const { game } = table();
    const [island, ring, ...others] = board(game, "Island", "Sol Ring", ...relics(3));
    const kappa = toHand(game, "Kappa Cannoneer");
    expect(offered(game, kappa)).toBe(true);
    expect([...castAsShown(game, kappa)].sort()).toEqual([...others].sort());
    for (const id of [island, ring, ...others]) expect(game.state.objects[id].tapped).toBe(true);
  });

  it("Kappa Cannoneer: the artifact with the only blue mana is kept for {U}, whichever came first", () => {
    for (const first of [["Sol Ring", "Seat of the Synod"], ["Seat of the Synod", "Sol Ring"]]) {
      const { game } = table();
      board(game, ...first, ...relics(4));
      const kappa = toHand(game, "Kappa Cannoneer");
      expect(offered(game, kappa), first.join(", ")).toBe(true);
      castAsShown(game, kappa);
    }
  });

  it("Kappa Cannoneer: a Signet makes the {U} off a Plains, and one that pays for nothing improvises", () => {
    const { game } = table();
    board(game, "Plains", "Azorius Signet", "Orzhov Signet", ...relics(3));
    const kappa = toHand(game, "Kappa Cannoneer");
    expect(offered(game, kappa)).toBe(true);
    castAsShown(game, kappa);
  });

  it("Kappa Cannoneer: a Treasure is tapped for {1} rather than sacrificed for it", () => {
    const { game } = table();
    const treasures = [spawn(game, "Treasure Token"), spawn(game, "Treasure Token")];
    board(game, "Island", ...relics(3));
    const kappa = toHand(game, "Kappa Cannoneer");
    castAsShown(game, kappa);
    for (const id of treasures) expect([zone(game, id), game.state.objects[id].tapped]).toEqual(["battlefield", true]);
  });

  it("Stoke the Flames: Palladium Myr makes {C}{C}, a Mountain and a red creature pay the {R}{R}", () => {
    const { game } = table();
    board(game, "Mountain", "Goblin Piker", "Palladium Myr");
    const stoke = toHand(game, "Stoke the Flames");
    expect(offered(game, stoke)).toBe(true);
    castAsShown(game, stoke, { targets: [ref(B)] });
  });

  it("Stoke the Flames: Vivi Ornitier makes {R} without being tapped, and pays the other {R} tapped", () => {
    const { game } = table();
    const [vivi] = board(game, "Vivi Ornitier", "Palladium Myr");
    game.state.objects[vivi].counters["+1/+1"] = 1;
    const stoke = toHand(game, "Stoke the Flames");
    expect(offered(game, stoke)).toBe(true);
    castAsShown(game, stoke, { targets: [ref(B)] });
  });

  it("Merrow Skyswimmer ({3}{W/U}{W/U}): a white and blue creature pays the symbol the land doesn't", () => {
    for (const land of ["Plains", "Island"]) {
      const { game } = table();
      board(game, land, "Reflector Mage", "Ornithopter", "Ornithopter", "Ornithopter");
      const angel = toHand(game, "Merrow Skyswimmer");
      expect(offered(game, angel), land).toBe(true);
      castAsShown(game, angel);
    }
  });

  it("Inspiring Statuary: a nonartifact spell improvised, Sol Ring tapped for its mana", () => {
    const { game } = table();
    // {4}{G}{G}: two Forests, Sol Ring's {C}{C}, the Statuary and a Relic.
    board(game, "Forest", "Forest", "Inspiring Statuary", "Sol Ring", "Darksteel Relic");
    const wurm = toHand(game, "Craw Wurm");
    expect(offered(game, wurm)).toBe(true);
    castAsShown(game, wurm);
  });

  it("Archway of Innovation: the next spell improvised, Sol Ring's {C}{C} and the Relic paying {3}", () => {
    const { game } = table();
    const [archway] = board(game, "Archway of Innovation", "Island", "Island", "Island", "Sol Ring", "Darksteel Relic");
    activate(game, archway, 1);
    const air = toHand(game, "Air Elemental");
    expect(offered(game, air)).toBe(true);
    castAsShown(game, air);
  });

  it("a bot casts what is offered so, paying as the offer says", () => {
    const { game } = table();
    board(game, "Island", "Sol Ring", ...relics(3));
    const kappa = toHand(game, "Kappa Cannoneer");
    const [offer] = offersOf(game, kappa);
    const [action] = candidateActions(offer, A);
    game.dispatch(action);
    expect(zone(game, kappa)).toBe("stack");
  });

  it("what mana and taps together can't pay isn't offered", () => {
    const { game } = table();
    // Six units, and no blue among them: the Ring's are colorless, and an artifact improvising pays only generic mana.
    board(game, "Wastes", "Sol Ring", ...relics(3));
    expect(offered(game, toHand(game, "Kappa Cannoneer"))).toBe(false);
  });

  it("a stack of Saprolings: as many of them convoke as are named, no more and no others", () => {
    const stacked = (...names: readonly string[]) => {
      const { game } = table();
      const [saprolings, ...others] = board(game, "Saproling Token", ...names);
      game.state.objects[saprolings].stackCount = 9;
      return { game, saprolings, others };
    };
    // {2}{R}{W} at X = 1: the Chancery's {W}{U}, the Swiftblade's {R} and one Saproling.
    const one = stacked("Boros Swiftblade", "Azorius Chancery");
    const awakener = toHand(one.game, "Wildfire Awakener");
    cast(one.game, awakener, { x: 1, convoke: [one.others[0], one.saprolings].map((creature) => ({ creature })), settle: false });
    expect(one.game.state.objects[one.others[0]].tapped).toBe(true);
    // {G}{G}{G}: two named and the Elves' own {G}; the Myr can pay for none of it, and no third Saproling does instead.
    const two = stacked("Iron Myr", "Llanowar Elves");
    const chord = toHand(two.game, "Chord of Calling");
    const named = (...ids: readonly ObjectId[]) => ({ type: "cast-spell", player: A, card: chord, targets: [], xValue: 0, convoke: ids.map((creature) => ({ creature })) }) as const;
    expect(two.game.canDispatch(named(two.saprolings, two.saprolings))).toBeNull();
    expect(two.game.canDispatch(named(two.saprolings, two.saprolings, two.others[0]))).not.toBeNull();
  });

  it("a stack of Soldiers under Cryptolith Rite: some of them convoke and others make mana", () => {
    // March of the Multitudes at X = 2: {2}{G}{W}{W} off two Soldiers named, the Plains and two more Soldiers' mana.
    const { game } = table();
    const [soldiers, plains] = board(game, "Soldier Token", "Plains", "Cryptolith Rite");
    game.state.objects[soldiers].stackCount = 5;
    cast(game, toHand(game, "March of the Multitudes"), { x: 2, convoke: [{ creature: soldiers }, { creature: soldiers }], settle: false });
    const tapped = game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].tapped && id !== plains);
    expect(tapped.reduce((n, id) => n + (game.state.objects[id].stackCount ?? 1), 0)).toBe(4);
    expect(game.state.players[A].manaPool).toEqual([]);
    // {2}{G}{W} at X = 2: all four named pay for it, though the Soldier left over would make any of it.
    const other = table().game;
    const [wolf, four] = board(other, "Watchwolf", "Soldier Token", "Cryptolith Rite");
    other.state.objects[four].stackCount = 4;
    const colossus = toHand(other, "Worldsoul Colossus");
    const named = [wolf, four, four, four].map((creature) => ({ creature }));
    expect(other.canDispatch({ type: "cast-spell", player: A, card: colossus, targets: [], xValue: 2, convoke: named })).toBeNull();
  });

  it("Barricade Breaker ({7}): Castle Garenbrig's six {G}, paid for with a Lotus and a Mind Stone, and a Relic improvising", () => {
    const { game } = table();
    board(game, "Castle Garenbrig", "Mind Stone", "Gilded Lotus", "Darksteel Relic");
    const breaker = toHand(game, "Barricade Breaker");
    expect(offered(game, breaker)).toBe(true);
    castAsShown(game, breaker);
  });

  it("Inspiring Statuary: a Lotus Petal pays a filter land's {1} where tapped for {1} it would leave the spell one short", () => {
    const { game } = table();
    // {4}{C}: the Wastes, the Expanse's {W}{U} off the Petal, the Statuary and a Relic.
    board(game, "Skycloud Expanse", "Inspiring Statuary", "Wastes", "Lotus Petal", "Darksteel Relic");
    const smasher = toHand(game, "Reality Smasher");
    expect(offered(game, smasher)).toBe(true);
    castAsShown(game, smasher);
  });

  it("Wildfire Awakener ({X}{1}{R}{W}): the two creatures named pay {1} and {R}, though the filter land makes {W}{W}", () => {
    const { game } = table();
    const [swiftblade, , , myr] = board(game, "Boros Swiftblade", "Mystic Gate", "Silver Myr", "Iron Myr");
    cast(game, toHand(game, "Wildfire Awakener"), { x: 0, convoke: [{ creature: myr }, { creature: swiftblade }], settle: false });
    expect([swiftblade, myr].map((id) => game.state.objects[id].tapped)).toEqual([true, true]);
  });
});

describe("a target that depends on X, and what is tapped toward the cost", () => {
  const improvising = (): Game => {
    const { game } = table();
    const [archway] = board(game, "Archway of Innovation", "Island", "Island", "Island", "Island", "Darksteel Relic", "Darksteel Relic", "Darksteel Relic");
    activate(game, archway, 1);
    return game;
  };

  it("Entrancing Melody ({X}{U}{U}) under Archway of Innovation: X = 4 off three Islands and three artifacts", () => {
    const game = improvising();
    const giant = spawn(game, "Hill Giant", B); // mana value 4
    spawn(game, "Grizzly Bears", B); // 2
    const melody = toHand(game, "Entrancing Melody");
    const xs = offersOf(game, melody).map((o) => o.xCost?.maxX);
    expect(xs).toEqual([2, 4]);
    castAsShown(game, melody, { x: 4, targets: [ref(giant)] });
  });

  it("Repeal ({X}{U}): the artifacts pay for X", () => {
    const game = improvising();
    const wurm = spawn(game, "Craw Wurm", B); // 6: two Islands past the {U}, and only three artifacts
    const angel = spawn(game, "Serra Angel", B); // 5
    const repeal = toHand(game, "Repeal");
    expect(offersOf(game, repeal).map((o) => o.targetOptions[0].some((t) => t.kind === "object" && t.object === wurm))).not.toContain(true);
    castAsShown(game, repeal, { x: 5, targets: [ref(angel)] });
  });
});

describe("the generic half of a monocolored hybrid symbol (rules 107.4e, 601.2b)", () => {
  /** A Hoarding Broodlord, tapped, `name` exiled with it ("Spells you cast from exile have convoke"). */
  const found = (name: string, ...others: readonly string[]): { game: Game; card: ObjectId } => {
    const { game, a } = table();
    const card = toLibrary(game, name);
    a.chooseFromZoneFn = () => [card];
    game.state.objects[enter(game, "Hoarding Broodlord")].tapped = true;
    board(game, ...others);
    return { game, card };
  };
  const thopters = (n: number): string[] => Array<string>(n).fill("Ornithopter");

  it("Hoarding Broodlord: six colorless creatures pay for Spectral Procession ({2/W}{2/W}{2/W})", () => {
    const { game, card } = found("Spectral Procession", ...thopters(6));
    expect(offersOf(game, card)[0]?.convoke).toMatchObject({ maxCreatures: 6, manaAffordable: false });
    expect(castAsShown(game, card)).toHaveLength(6);
  });

  it("Hoarding Broodlord: two Plains and two creatures pay for it, {W}{W}{2}", () => {
    const { game, card } = found("Spectral Procession", "Plains", "Plains", ...thopters(2));
    castAsShown(game, card);
  });

  it("Hoarding Broodlord: a white creature pays a {W} of it, or {1} where six must share it", () => {
    const four = found("Spectral Procession", "Savannah Lions", ...thopters(4));
    castAsShown(four.game, four.card);
    // Six named, the Lions among them: {2}{2}{2}, one each.
    const six = found("Spectral Procession", "Savannah Lions", ...thopters(5));
    const all = six.game.battlefield.filter((id) => ["Savannah Lions", "Ornithopter"].includes(six.game.state.objects[id].cardName));
    cast(six.game, six.card, { via: "impulse", convoke: all.map((creature) => ({ creature })), settle: false });
    expect(zone(six.game, six.card)).toBe("stack");
  });

  it("Hoarding Broodlord: two Swamps and four creatures pay for Consume Spirit with X = 4 ('Spend only black mana on X')", () => {
    const { game, card } = found("Consume Spirit", "Swamp", "Swamp", ...thopters(4)); // {X}{1}{B}
    expect(offersOf(game, card)[0]?.xCost?.maxX).toBe(4);
    castAsShown(game, card, { x: 4, targets: [ref(B)] });
  });

  it("Inspiring Statuary: six artifacts pay for Beseech the Queen ({2/B}{2/B}{2/B})", () => {
    const { game } = table();
    board(game, "Inspiring Statuary", ...thopters(6));
    castAsShown(game, toHand(game, "Beseech the Queen"));
  });

  it("Teval, Arbiter of Virtue: six cards exiled from the graveyard pay for it", () => {
    const { game } = table();
    spawn(game, "Teval, Arbiter of Virtue");
    const cards = Array.from({ length: 6 }, () => toGraveyard(game, "Wastes"));
    const queen = toHand(game, "Beseech the Queen");
    expect(offersOf(game, queen)[0]?.delve).toMatchObject({ minCards: 6, maxCards: 6 });
    cast(game, queen, { delve: cards, settle: false });
    expect(zone(game, queen)).toBe("stack");
  });

  it("three symbols of three colors: what the lands can't make is paid with the creatures", () => {
    // Kin-Tree Severance ({2/W}{2/B}{2/G}) with a Swamp and four creatures, in whichever order the symbols stand.
    for (const land of ["Plains", "Swamp", "Forest"]) {
      const { game, card } = found("Kin-Tree Severance", land, ...thopters(4));
      spawn(game, "Craw Wurm", B);
      expect(offered(game, card), land).toBe(true);
    }
  });
});

describe("mana a player makes by hand", () => {
  // A deck of Bears: nothing else to play without mana.
  const bare = () => table({ openingHandSize: 0, deck: "Grizzly Bears" });

  it("Skirk Prospector: 'Sacrifice a Goblin: Add {R}' is something to do while its mana would cast the card in hand", () => {
    const { game } = bare();
    const prospector = spawn(game, "Skirk Prospector");
    const goblin = spawn(game, "Raging Goblin");
    const bolt = toHand(game, "Lightning Bolt");
    expect(game.isDeadForMana(A)).toBe(false);
    activate(game, prospector, 0, { sacrifice: goblin });
    cast(game, bolt, { targets: [ref(B)] });
    expect(life(game, B)).toBe(17);
  });

  it("Skirk Prospector: and in answer to a removal spell, with nothing in hand", () => {
    const { game } = bare();
    spawn(game, "Skirk Prospector");
    const goblin = spawn(game, "Raging Goblin");
    lands(game, "Plains", 1, B);
    const swords = toHand(game, "Swords to Plowshares", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, swords, { player: B, targets: [ref(goblin)], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    expect(game.state.priority.holder).toBe(A);
    expect(game.isDeadForMana(A)).toBe(false);
  });

  it("Simian Spirit Guide, an Eldrazi Spawn: a window is kept where their mana casts something, and passed where it doesn't", () => {
    for (const [name, where] of [["Simian Spirit Guide", "hand"], ["Eldrazi Spawn Token", "battlefield"]] as const) {
      for (const spell of ["Lightning Bolt", "Darksteel Relic", "Serra Angel"]) {
        const { game } = bare();
        if (where === "hand") toHand(game, name);
        else spawn(game, name);
        // Something else in play, so that the window holds a land's mana too.
        spawn(game, "Forest", A, { tapped: true });
        toHand(game, spell);
        // {R} for the Bolt off the Guide alone; the Relic is free, so never dead; five mana for the Angel off neither.
        const castable = spell === "Darksteel Relic" || (spell === "Lightning Bolt" && where === "hand");
        expect(game.isDeadForMana(A), `${name}, ${spell}`).toBe(!castable);
      }
    }
  });

  /** Alice's window, with `battlefield` hers and `inHand` all her hand. */
  const window = (battlefield: readonly string[], inHand: readonly string[], set: (game: Game) => void = () => {}): Game => {
    const { game } = bare();
    game.state.zones.perPlayer[A].hand.splice(0); // the turn's draw
    board(game, ...battlefield);
    for (const name of inHand) toHand(game, name);
    set(game);
    return game;
  };
  const nothingButMana = (...holding: Parameters<typeof window>): boolean => window(...holding).isDeadForMana(A);
  const nothingToCast = (...holding: Parameters<typeof window>): boolean => window(...holding).isDeadButForAbilities(A);

  it("Simian Spirit Guide: exiled for mana it isn't there to be cast, but another one is", () => {
    expect(nothingButMana(["Mountain", "Mountain"], ["Simian Spirit Guide"])).toBe(true);
    expect(nothingButMana(["Mountain", "Mountain"], ["Simian Spirit Guide", "Simian Spirit Guide"])).toBe(false);
  });

  it("Lion's Eye Diamond: its mana casts nothing of the hand it discards, but does what waits in the graveyard", () => {
    expect(nothingButMana(["Lion's Eye Diamond"], ["Lightning Bolt"])).toBe(true);
    expect(nothingButMana(["Lion's Eye Diamond"], ["Lightning Bolt"], (game) => void toGraveyard(game, "Faithless Looting"))).toBe(false);
  });

  it("Cadaverous Bloom: the card exiled for {G}{G} isn't the one cast with it", () => {
    expect(nothingButMana(["Cadaverous Bloom"], ["Grizzly Bears"])).toBe(true);
    expect(nothingButMana(["Cadaverous Bloom"], ["Grizzly Bears", "Wrath of God"])).toBe(false);
  });

  it("Gilded Goose: the one Food it sacrifices for mana isn't there for Shrapnel Blast to sacrifice, but another one is", () => {
    expect(nothingToCast(["Mountain", "Gilded Goose", "Food Token"], ["Shrapnel Blast"])).toBe(true);
    expect(nothingToCast(["Mountain", "Gilded Goose", "Food Token", "Food Token"], ["Shrapnel Blast"])).toBe(false);
  });

  it("Phyrexian Altar and a stack of Saprolings: one of them makes Village Rites' {B}, and a second is its sacrifice", () => {
    const stacked = (tokens: number) => (game: Game): void => {
      const saprolings = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].cardName === "Saproling Token");
      if (saprolings !== undefined) game.state.objects[saprolings].stackCount = tokens;
    };
    expect(nothingToCast(["Phyrexian Altar", "Saproling Token"], ["Village Rites"], stacked(1))).toBe(true);
    expect(nothingToCast(["Phyrexian Altar", "Saproling Token"], ["Village Rites"], stacked(2))).toBe(false);
  });

  it("Food Chain: a creature makes as much as it costs and one more, for creature spells alone", () => {
    expect(nothingToCast(["Food Chain", "Memnite"], ["Hill Giant"])).toBe(true);
    expect(nothingToCast(["Food Chain", "Hill Giant"], ["Lava Axe"])).toBe(true);
    expect(nothingToCast(["Food Chain", "Hill Giant"], ["Hill Giant"])).toBe(false);
  });

  it("Aether Hub: tapped for {C} or for a color, not for both", () => {
    const charged = (game: Game): void => void (game.state.players[A].energy = 1);
    expect(nothingButMana(["Aether Hub"], ["Goblin Piker"], charged)).toBe(true);
    expect(nothingButMana(["Aether Hub"], ["Raging Goblin"], charged)).toBe(false);
  });

  it("Deadly Dispute: an Eldrazi Spawn sacrificed for its {C} isn't there to be sacrificed as its cost", () => {
    expect(nothingButMana(["Swamp", "Eldrazi Spawn Token"], ["Deadly Dispute"])).toBe(true);
    expect(nothingButMana(["Swamp", "Eldrazi Spawn Token", "Darksteel Relic"], ["Deadly Dispute"])).toBe(false);
  });

  it("asking what hand-made mana could do changes nothing", () => {
    const { game } = bare();
    spawn(game, "Phyrexian Altar");
    for (let i = 0; i < 3; i += 1) spawn(game, "Raging Goblin");
    toHand(game, "Hill Giant");
    const before = JSON.stringify(game.snapshot());
    const offers = JSON.stringify(game.legalActions(A));
    expect(game.isDeadForMana(A)).toBe(false);
    expect(game.isDeadButForAbilities(A)).toBe(false);
    expect(JSON.stringify(game.snapshot())).toBe(before);
    expect(JSON.stringify(game.legalActions(A))).toBe(offers);
  });
});

describe("mana a player makes by hand while something is being paid for (rules 605.3a, 608.2g, 508.1i)", () => {
  /** Bob's Rhystic Study asks about alice's Llanowar Elves, cast off her only land, with `names` on her side. */
  const studied = (...names: readonly string[]): Game => {
    const { game } = table();
    spawn(game, "Rhystic Study", B);
    board(game, "Forest", ...names);
    for (const name of ["Grizzly Bears", "Hill Giant"]) toHand(game, name);
    cast(game, toHand(game, "Llanowar Elves"), { settle: false });
    game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
    return game;
  };
  const asked = (game: Game) => {
    const offer = game.legalActions(A).find((o) => o.kind === "choose-modes");
    return offer?.kind === "choose-modes" ? offer : undefined;
  };

  it("Skirk Prospector: a Goblin sacrificed pays the {1} Rhystic Study asks for as its ability resolves", () => {
    const game = studied("Skirk Prospector", "Raging Goblin");
    const [prospector, goblin] = ["Skirk Prospector", "Raging Goblin"].map((name) => named(game, name)[0]);
    expect(asked(game)?.payFirst).toBe(true);
    // A yes waits for the mana; a bot, which makes none by hand, says no.
    const yes = { type: "choose-modes", player: A, modes: [0] } as const;
    expect(game.canDispatch(yes)).toMatch(/must make the mana/);
    expect(decisionFor("choose-modes").candidates?.(asked(game) as never, A, 8, {} as never)).toEqual([{ type: "choose-modes", player: A, modes: [] }]);
    game.dispatch({ type: "activate-ability", player: A, source: prospector, abilityIndex: 0, targets: [], sacrifice: goblin });
    expect(zone(game, goblin)).toBe("graveyard");
    expect(asked(game)?.payFirst).toBeUndefined();
    const before = hand(game, B).length;
    game.dispatch(yes);
    settle(game);
    expect(hand(game, B).length).toBe(before);
    expect(game.state.players[A].manaPool).toEqual([]);
  });

  it("an Eldrazi Spawn or a creature to Phyrexian Altar pays it as well, a commander among them", () => {
    for (const names of [["Eldrazi Spawn Token"], ["Phyrexian Altar", "Grizzly Bears"]]) {
      const game = studied(...names);
      expect(asked(game)?.payFirst, names.join(", ")).toBe(true);
    }
    const { game } = table({ commanders: ["Krenko, Mob Boss"] });
    const [, altar] = board(game, "Forest", "Phyrexian Altar");
    const krenko = game.state.zones.shared.command[0];
    game.debugApplyEffect(A, { kind: "add-mana", mana: "R", amount: 4 });
    cast(game, krenko);
    expect(zone(game, krenko)).toBe("battlefield");
    spawn(game, "Rhystic Study", B);
    cast(game, toHand(game, "Llanowar Elves"), { settle: false });
    game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
    expect(asked(game)?.payFirst).toBe(true);
    game.dispatch({ type: "activate-ability", player: A, source: altar, abilityIndex: 0, targets: [], sacrifice: krenko, manaColors: ["R"] });
    expect(zone(game, krenko)).not.toBe("battlefield");
    game.dispatch({ type: "choose-modes", player: A, modes: [0] });
    settle(game);
    expect(game.state.players[A].manaPool).toEqual([]);
    expect(["command", "graveyard"]).toContain(zone(game, krenko));
  });

  it("nothing is asked where nothing by hand would pay it", () => {
    // The Prospector is a Goblin itself; the Altar has no creature to take.
    expect(asked(studied("Phyrexian Altar"))).toBeUndefined();
    expect(asked(studied("Skirk Prospector"))?.payFirst).toBe(true);
  });

  it("Mana Leak: nobody is asked for {3} that Phyrexian Tower and a creature can't make, tapped once", () => {
    for (const [others, pays] of [[["Grizzly Bears"], false], [["Grizzly Bears", "Swamp"], true]] as const) {
      const { game } = table();
      board(game, "Phyrexian Tower", ...others);
      const opt = toHand(game, "Ornithopter");
      cast(game, opt, { settle: false });
      game.dispatch({ type: "pass-priority", player: A });
      board(game);
      for (const id of [spawn(game, "Island", B), spawn(game, "Island", B)]) game.state.objects[id].tapped = false;
      cast(game, toHand(game, "Mana Leak", B), { player: B, targets: [ref(opt)], settle: false });
      game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
      expect(asked(game)?.payFirst, others.join(", ")).toBe(pays ? true : undefined);
    }
  });

  it("nothing is asked where only a card discarded or exiled from the hand would pay: no such ability can be used as it waits", () => {
    for (const name of ["Cadaverous Bloom", "Skirge Familiar", "Lion's Eye Diamond"]) expect(asked(studied(name)), name).toBeUndefined();
  });

  it("ward {2}: two creatures given to Phyrexian Altar pay it, and nobody is asked with one", () => {
    for (const creatures of [1, 2]) {
      const { game } = table();
      const [, altar, ...bears] = board(game, "Mountain", "Phyrexian Altar", ...Array<string>(creatures).fill("Grizzly Bears"));
      const aerialist = spawn(game, "Waterfall Aerialist", B);
      cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(aerialist)], settle: false });
      game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
      expect(asked(game)?.payFirst).toBe(creatures === 2 ? true : undefined);
      if (creatures === 2) {
        for (const bear of bears) game.dispatch({ type: "activate-ability", player: A, source: altar, abilityIndex: 0, targets: [], sacrifice: bear, manaColors: ["R"] });
        game.dispatch({ type: "choose-modes", player: A, modes: [0] });
        settle(game);
      }
      expect(zone(game, aerialist)).toBe(creatures === 2 ? "graveyard" : "battlefield");
    }
  });

  it("Thrull Wizard: {B} or {3} by hand is asked as one of them, so that a yes waits for its mana", () => {
    const { game } = table();
    board(game, "Swamp", "Phyrexian Altar", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears");
    const ritualist = toHand(game, "Vampire of the Dire Moon");
    const wizard = spawn(game, "Thrull Wizard", B);
    for (const id of [spawn(game, "Swamp", B), spawn(game, "Swamp", B)]) game.state.objects[id].tapped = false;
    cast(game, ritualist, { settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    game.dispatch({ type: "activate-ability", player: B, source: wizard, abilityIndex: 0, targets: [ref(ritualist)] });
    game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
    expect(asked(game)?.modeTexts).toHaveLength(1);
    expect(asked(game)?.payFirst).toBe(true);
    expect(game.canDispatch({ type: "choose-modes", player: A, modes: [0] })).toMatch(/must make the mana/);
  });

  it("Simian Spirit Guide: exiled for mana as an attack's cost is paid under Propaganda", () => {
    for (const taxed of [true, false]) {
      const { game } = table();
      if (taxed) spawn(game, "Propaganda", B);
      const bears = spawn(game, "Grizzly Bears");
      const guides = [toHand(game, "Simian Spirit Guide"), toHand(game, "Simian Spirit Guide")];
      game.advanceUntil((s) => s.awaiting?.kind === "attackers");
      const attack = { type: "declare-attackers", player: A, attackers: [{ attacker: bears, defender: B }] } as const;
      const exile = (source: ObjectId) => ({ type: "activate-ability", player: A, source, abilityIndex: 0, targets: [] }) as const;
      if (!taxed) {
        // No cost, no chance to make mana for it (rule 508.1i).
        expect(game.canDispatch(exile(guides[0]))).not.toBeNull();
        expect(game.canDispatch(attack)).toBeNull();
        continue;
      }
      expect(game.canDispatch(attack)).not.toBeNull();
      expect(game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === guides[0])).toBe(true);
      for (const guide of guides) game.dispatch(exile(guide));
      expect(game.state.awaiting?.kind).toBe("attackers");
      game.dispatch(attack);
      expect(game.state.objects[bears].attacking).toBe(B);
      expect(game.state.players[A].manaPool).toEqual([]);
    }
  });

  it("Simian Spirit Guide: and as a block's is, with Archangel of Tithes attacking (rule 509.1e)", () => {
    const { game } = table();
    // The Archangel flies: it's the creature beside it that can be blocked.
    const [archangel, lions] = [spawn(game, "Archangel of Tithes"), spawn(game, "Savannah Lions")];
    const bears = spawn(game, "Grizzly Bears", B);
    const guide = toHand(game, "Simian Spirit Guide", B);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    game.dispatch({ type: "declare-attackers", player: A, attackers: [archangel, lions].map((attacker) => ({ attacker, defender: B })) });
    game.advanceUntil((s) => s.awaiting?.kind === "blockers");
    const block = { type: "declare-blockers", player: B, blocks: [{ blocker: bears, attacker: lions }] } as const;
    expect(game.canDispatch(block)).not.toBeNull();
    game.dispatch({ type: "activate-ability", player: B, source: guide, abilityIndex: 0, targets: [] });
    game.dispatch(block);
    expect(game.state.objects[bears].blocking).toBe(lions);
    expect(game.state.players[B].manaPool).toEqual([]);
  });

  it("an attack that costs only life gives no chance to make mana", () => {
    const { game } = table();
    // Sivitri, Dragon Master's +1: 2 life a creature.
    game.debugApplyEffect(B, { kind: "player-effect", duration: "until-your-next-turn", attackTax: { life: 2, covers: "you-and-planeswalkers" } });
    spawn(game, "Grizzly Bears");
    const guide = toHand(game, "Simian Spirit Guide");
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    expect(game.legalActions(A).some((o) => o.kind === "declare-attackers" && o.attackTax?.lifePerCreature !== undefined)).toBe(true);
    expect(game.canDispatch({ type: "activate-ability", player: A, source: guide, abilityIndex: 0, targets: [] })).not.toBeNull();
  });
});

describe("which floating mana pays", () => {
  const pool = (game: Game): string => game.state.players[A].manaPool.map((m) => m.type).sort().join("");

  it("Arena of Glory: its {R} goes on the creature spell first, for the haste, and one of the two is enough", () => {
    const { game } = table();
    const [arena] = board(game, "Arena of Glory", "Mountain");
    game.debugApplyEffect(A, { kind: "add-mana", mana: "R", amount: 6 });
    activate(game, arena, 1);
    expect(pool(game)).toBe("RRRRRRR");
    const krenko = toHand(game, "Krenko, Mob Boss"); // {2}{R}{R}
    const giant = toHand(game, "Goblin Piker"); // {1}{R}
    cast(game, krenko);
    expect(keywords(game, krenko).has("haste")).toBe(true);
    // Its other {R} is still there for the next creature.
    cast(game, giant);
    expect(keywords(game, giant).has("haste")).toBe(true);
  });

  it("Pyromancer's Goggles: its {R} pays for the red instant, which is copied", () => {
    const { game } = table();
    const [goggles] = board(game, "Pyromancer's Goggles");
    game.debugApplyEffect(A, { kind: "add-mana", mana: "R", amount: 2 });
    activate(game, goggles);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    expect(life(game, B)).toBe(14);
    expect(pool(game)).toBe("RR");
  });

  it("Elvish Spirit Guide: its mana wasn't produced by a creature on the battlefield (Myr Superion's ruling)", () => {
    const { game } = table();
    const superion = toHand(game, "Myr Superion");
    for (const guide of [toHand(game, "Elvish Spirit Guide"), toHand(game, "Elvish Spirit Guide")]) activate(game, guide);
    expect(pool(game)).toBe("GG");
    expect(game.canDispatch({ type: "cast-spell", player: A, card: superion, targets: [] })).not.toBeNull();
    // A creature sacrificed for its mana made it as one.
    const { game: other } = table();
    const pets = [spawn(other, "Blood Pet"), spawn(other, "Blood Pet")];
    for (const pet of pets) activate(other, pet);
    expect(other.canDispatch({ type: "cast-spell", player: A, card: toHand(other, "Myr Superion"), targets: [] })).toBeNull();
  });
});
