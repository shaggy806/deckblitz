/**
 * What a read of the whole code found on 2026-12-23 about what costs, mana and
 * targets are asked: each question here had two answers, or was asked of
 * something that couldn't answer it.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { matchesFilter } from "../filter.js";
import type { Game } from "../game.js";
import type { ManaSource } from "../mana-payment.js";
import { MANA_TYPES, poolCounts } from "../mana.js";
import type { ManaType } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, activate, B, C, cast, lands, life, ref, spawn, table, toGraveyard, toHand, zone } from "./harness.js";

/** Alice's mana, the types she has some of. */
const pool = (game: Game): Partial<Record<ManaType, number>> =>
  Object.fromEntries(Object.entries(poolCounts(game.state.players[A].manaPool)).filter(([, n]) => n > 0));

describe("a triggered mana ability triggers an additional time too (rules 603.2d, 605.4)", () => {
  it("Kinnan's, with Annie Joins Up: Sol Ring makes four", () => {
    const { game } = table();
    spawn(game, "Kinnan, Bonder Prodigy");
    spawn(game, "Annie Joins Up");
    const ring = spawn(game, "Sol Ring");
    activate(game, ring);
    expect(pool(game)).toEqual({ C: 4 });
  });

  it("and it pays for a spell that costs four", () => {
    const { game } = table();
    spawn(game, "Kinnan, Bonder Prodigy");
    spawn(game, "Annie Joins Up");
    spawn(game, "Sol Ring");
    const throne = toHand(game, "Roaming Throne");
    cast(game, throne);
    expect(zone(game, throne)).toBe("battlefield");
  });

  /** Alice's board with Fractured Realm out: "If a triggered ability of a
   * permanent you control triggers, that ability triggers an additional time." */
  const fractured = (): Game => {
    const { game } = table();
    lands(game, "Island", 7);
    cast(game, toHand(game, "Mirror Room // Fractured Realm"), { face: 2 });
    return game;
  };

  it("Mirari's Wake's and an Aura's, with Fractured Realm", () => {
    const game = fractured();
    spawn(game, "Mirari's Wake");
    const forest = spawn(game, "Forest");
    game.state.objects[spawn(game, "Wild Growth")].attachedTo = forest;
    activate(game, forest);
    // Its own, two from the Wake and two from the Growth.
    expect(pool(game)).toEqual({ G: 5 });
  });

  it("each time it makes its own choice: two colors off Fertile Ground", () => {
    const game = fractured();
    const forest = spawn(game, "Forest");
    game.state.objects[spawn(game, "Fertile Ground")].attachedTo = forest;
    const picks = game
      .legalActions(A)
      .flatMap((o) => (o.kind === "activate-ability" && o.source === forest ? [(o.manaColors ?? []).join("")] : []));
    // {W} then {U} is {U} then {W}.
    expect(picks).toHaveLength(15);
    expect(picks).toContain("WU");
    game.dispatch({ type: "activate-ability", player: A, source: forest, abilityIndex: 0, targets: [], manaColors: ["W", "U"] });
    expect(pool(game)).toEqual({ G: 1, W: 1, U: 1 });
  });

  it("and does the rest of what it does: Overabundance's damage", () => {
    const game = fractured();
    spawn(game, "Overabundance");
    activate(game, spawn(game, "Forest"));
    expect(pool(game)).toEqual({ G: 3 });
    expect(life(game)).toBe(18);
  });

  it("and a payment lists what a land can make once, not every order of what each trigger adds", () => {
    const game = fractured();
    for (const name of ["Mirari's Wake", "Zendikar Resurgent", "Heartbeat of Spring", "Dictate of Karametra"]) spawn(game, name);
    const turf = spawn(game, "Gruul Turf");
    game.state.objects[turf].tapped = false;
    const sources = (game as unknown as { manaSources(player: PlayerId): readonly ManaSource[] }).manaSources(A);
    const options = sources.find((source) => source.id === turf)?.options ?? [];
    // {R}{G}, and eight more of either: from none of them {R} to all.
    expect(options.map(({ fixed }) => fixed.filter((type) => type === "R").length).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("not one the doubler doesn't reach: Annie Joins Up speaks of legendary creatures, hers", () => {
    const { game } = table();
    spawn(game, "Annie Joins Up", B);
    spawn(game, "Kinnan, Bonder Prodigy");
    const ring = spawn(game, "Sol Ring");
    activate(game, ring);
    expect(pool(game)).toEqual({ C: 3 });
    const other = table().game;
    spawn(other, "Annie Joins Up");
    spawn(other, "Crypt Ghast");
    const swamp = spawn(other, "Swamp");
    activate(other, swamp);
    expect(pool(other)).toEqual({ B: 2 });
  });
});

describe("what a land with any-color Auras on it can be tapped for", () => {
  /** What tapping `land` is offered to make beside its own, a letter a unit. */
  const offered = (game: Game, land: ObjectId): string[] =>
    game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === land ? [(o.manaColors ?? []).join("")] : []));

  it("is each two colors once: {W} off one Aura and {U} off the other is {U} and {W}", () => {
    const { game } = table();
    const forest = spawn(game, "Forest");
    for (const aura of ["Fertile Ground", "Trace of Abundance"]) game.state.objects[spawn(game, aura)].attachedTo = forest;
    const picks = offered(game, forest);
    expect(picks).toHaveLength(15);
    expect(new Set(picks.map((pick) => [...pick].sort().join("")))).toHaveProperty("size", 15);
  });

  it("but {W} of a snow Aura's isn't {W} of the other's", () => {
    const { game } = table();
    const forest = spawn(game, "Forest");
    for (const aura of ["Fertile Ground", "Glittering Frost"]) game.state.objects[spawn(game, aura)].attachedTo = forest;
    expect(offered(game, forest)).toHaveLength(25);
  });
});

describe("what an action can be paid for is asked at the price it will have", () => {
  const tapForMana = (game: Game, land: ObjectId): void =>
    void game.dispatch({ type: "activate-ability", player: A, source: land, abilityIndex: 0, targets: [] });

  it("Crypt Rats at X = 2 isn't paid by the one Swamp untapped, {B}{B} floating left alone", () => {
    const { game } = table();
    const rats = spawn(game, "Crypt Rats");
    const swamps = lands(game, "Swamp", 3);
    for (const swamp of swamps.slice(0, 2)) tapForMana(game, swamp);
    const action = { type: "activate-ability" as const, player: A, source: rats, abilityIndex: 0, targets: [], xValue: 2 };
    expect(game.sparesPool(action)).toBe(false);
    // Marked to spare it, it is paid as it would be unmarked.
    game.dispatch({ ...action, sparePool: true });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    expect(pool(game)).toEqual({});
    expect(game.canDispatch({ ...action, xValue: 1 })).toBeNull();
    expect(game.canDispatch(action)).toMatch(/cannot pay/);
  });

  /** The most X the offers to cast `card` name, `which` telling one from the rest. */
  const mostX = (game: Game, card: ObjectId, which: (offer: Extract<LegalAction, { kind: "cast-spell" }>) => boolean): number | undefined =>
    game.legalActions(A).flatMap((o) => (o.kind === "cast-spell" && o.card === card && which(o) ? [o.xCost?.maxX] : []))[0];

  it("the most X offered is paid with what may pay for that way of casting: a bestowed Hydra is no creature spell", () => {
    const { game } = table();
    lands(game, "Forest", 3);
    spawn(game, "Beastcaller Savant");
    const bears = spawn(game, "Grizzly Bears");
    const hydra = toHand(game, "Nyxborn Hydra");
    expect(mostX(game, hydra, (o) => o.overload !== true)).toBe(3);
    // {X}{G}{G} off the Forests alone.
    expect(mostX(game, hydra, (o) => o.overload === true)).toBe(1);
    const bestowed = (xValue: number) =>
      ({ type: "cast-spell", player: A, card: hydra, targets: [ref(bears)], overload: true, xValue }) as const;
    expect([game.canDispatch(bestowed(1)), game.canDispatch(bestowed(2))]).toEqual([null, expect.stringMatching(/cannot pay/)]);
  });

  it("and a kicked spell's X with the mana only a kicked spell may spend", () => {
    const { game } = table();
    lands(game, "Forest", 7);
    spawn(game, "Elfhame Druid");
    const verdeloth = toHand(game, "Verdeloth the Ancient");
    // {4}{G}{G} and {X}, off seven Forests and the Druid's {G}{G}.
    expect(mostX(game, verdeloth, (o) => o.kicked === true)).toBe(3);
    const kicked = (xValue: number) => ({ type: "cast-spell", player: A, card: verdeloth, targets: [], kicked: true, xValue }) as const;
    expect([game.canDispatch(kicked(3)), game.canDispatch(kicked(4))]).toEqual([null, expect.stringMatching(/cannot pay/)]);
  });

  it("and a kicker's X beside an alternative cost: Thieving Skydiver for Jodah's {W}{U}{B}{R}{G}", () => {
    const { game } = table();
    spawn(game, "Jodah, Archmage Eternal");
    lands(game, "Mana Confluence", 7);
    const skydiver = toHand(game, "Thieving Skydiver");
    // Two of the seven are left for {X}, which can't be 0.
    expect(game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === skydiver && o.kicked === true && o.altCost === true)).toMatchObject({
      xCost: { minX: 1, maxX: 2 },
    });
    const kicked = (xValue: number) =>
      ({ type: "cast-spell", player: A, card: skydiver, targets: [], kicked: true, altCost: true, xValue }) as const;
    expect([game.canDispatch(kicked(2)), game.canDispatch(kicked(3))]).toEqual([null, expect.stringMatching(/cannot pay/)]);
  });

  it("a harmonized spell is priced by what it targets, the creature tapped for it counted", () => {
    const { game } = table();
    lands(game, "Island", 2);
    const angel = spawn(game, "Serra Angel", A);
    const regent = spawn(game, "Icefall Regent", B);
    const bears = spawn(game, "Grizzly Bears", B);
    const rebuff = toGraveyard(game, "Ureni's Rebuff");
    const at = (target: ObjectId) =>
      ({ type: "cast-spell", player: A, card: rebuff, via: "harmonize", tap: [angel], targets: [ref(target)] }) as const;
    // {5}{U} less the Angel's 4 is {1}{U}, and {2} more to target the Regent.
    expect(game.canDispatch(at(bears))).toBeNull();
    expect(game.canDispatch(at(regent))).toMatch(/cannot pay/);
    expect(() => game.dispatch(at(regent))).toThrow(/cannot pay/);
    lands(game, "Island", 2);
    expect(game.canDispatch(at(regent))).toBeNull();
    cast(game, rebuff, { via: "harmonize", tap: [angel], targets: [ref(regent)] });
    expect(zone(game, regent)).toBe("hand");
  });
});

describe("pips paid with life by choice, under a discount past the generic mana", () => {
  const tapped = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => game.state.objects[id].tapped).length;
  const beseeched = (phyrexianLife: number | undefined): { game: Game; swamps: ObjectId[] } => {
    const { game } = table();
    spawn(game, "K'rrik, Son of Yawgmoth");
    spawn(game, "Jet Medallion");
    const swamps = lands(game, "Swamp", 3);
    const beseech = toHand(game, "Beseech the Queen");
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === beseech);
    expect(offer).toMatchObject({ phyrexianPips: 3 });
    cast(game, beseech, { settle: false, ...(phyrexianLife !== undefined ? { phyrexianLife } : {}) });
    return { game, swamps };
  };

  it("K'rrik and Jet Medallion: Beseech the Queen's three {2/B} for 6 life, and no land", () => {
    const { game, swamps } = beseeched(3);
    expect(life(game)).toBe(14);
    expect(tapped(game, swamps)).toBe(0);
  });

  it("one of them for 2 life, and the other two from the Swamps", () => {
    const { game, swamps } = beseeched(1);
    expect(life(game)).toBe(18);
    expect(tapped(game, swamps)).toBe(2);
  });

  it("and none unless the player says so, while mana pays", () => {
    const { game, swamps } = beseeched(undefined);
    expect(life(game)).toBe(20);
    expect(tapped(game, swamps)).toBe(3);
  });

  it("and life pays the {B} that mana is wanted for elsewhere, wherever it stands in the cost", () => {
    const { game } = table();
    spawn(game, "K'rrik, Son of Yawgmoth");
    const held = ["Mountain", "Island", "Swamp"].map((name) => spawn(game, name));
    // {2/B}{2/R}{2/G}: 2 life, the Mountain, and the other two for the {2/G}.
    const reaper = toHand(game, "The Reaper, King No More");
    cast(game, reaper, { settle: false });
    expect(life(game)).toBe(18);
    expect(tapped(game, held)).toBe(3);
  });

  it("but never an X, though only black mana may be spent on it (K'rrik's ruling)", () => {
    const { game } = table();
    spawn(game, "K'rrik, Son of Yawgmoth");
    lands(game, "Swamp", 3);
    const drain = toHand(game, "Consume Spirit");
    // {X}{1}{B}: the {B} in life, {1} and X = 2 off the Swamps.
    expect(game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === drain)).toMatchObject({ phyrexianPips: 1, xCost: { maxX: 2 } });
    const at = (xValue: number) => ({ type: "cast-spell", player: A, card: drain, targets: [ref(B)], xValue }) as const;
    expect([game.canDispatch(at(2)), game.canDispatch(at(3))]).toEqual([null, expect.stringMatching(/cannot pay/)]);
    // "Spend only black and/or red mana on X": {X}{2}{B}.
    const burn = toHand(game, "Soul Burn");
    expect(game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === burn)).toMatchObject({ xCost: { maxX: 1 } });
    const plains = table().game;
    spawn(plains, "K'rrik, Son of Yawgmoth");
    lands(plains, "Plains", 2);
    const rats = spawn(plains, "Crypt Rats");
    expect(plains.canDispatch({ type: "activate-ability", player: A, source: rats, abilityIndex: 0, targets: [], xValue: 1 })).toMatch(/cannot pay/);
  });
});

describe("hybrid symbols that could each use the mana another needs", () => {
  /** Whether alice can cast `name` with just `held`. */
  const castable = (name: string, ...held: readonly string[]): boolean => {
    const { game } = table();
    for (const land of held) spawn(game, land);
    return game.canDispatch({ type: "cast-spell", player: A, card: toHand(game, name), targets: [] }) === null;
  };

  it("are paid whichever way there is: Ulalek, Fused Atrocity off colored lands and colorless ones", () => {
    const ulalek = (...held: readonly string[]): boolean => castable("Ulalek, Fused Atrocity", ...held);
    const wastes = (n: number): string[] => Array<string>(n).fill("Wastes");
    // {C/W}{C/U}{C/B}{C/R}{C/G}: one is a color's, the other four the colorless.
    for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) expect([land, ulalek(land, ...wastes(4))]).toEqual([land, true]);
    expect(ulalek("Plains", "Island", "Swamp", "Mountain", ...wastes(1))).toBe(true);
    // But a second Plains has no symbol to pay.
    expect(ulalek("Plains", "Plains", ...wastes(3))).toBe(false);
  });

  it("and Leyline of the Guildpact, whose four all take {G}", () => {
    const leyline = (...held: readonly string[]): boolean => castable("Leyline of the Guildpact", ...held);
    expect(leyline("Plains", "Island", "Swamp", "Forest")).toBe(true);
    expect(leyline("Forest", "Forest", "Forest", "Mountain")).toBe(true);
    expect(leyline("Forest", "Plains", "Plains", "Forest")).toBe(false);
  });
});

describe("lands that read what other lands could produce (rule 106.7)", () => {
  /** The types `land` could produce. */
  const could = (game: Game, land: ObjectId): string =>
    MANA_TYPES.filter((type) => matchesFilter(game.state, game.registry, land, { couldProduce: type }, { you: A })).join("");

  it("don't help each other until another land lets one of them make mana (the Exotic Orchard ruling)", () => {
    const { game } = table();
    const reading = [spawn(game, "Exotic Orchard"), spawn(game, "Exotic Orchard", B), spawn(game, "Reflecting Pool", B)];
    expect(reading.map((land) => could(game, land))).toEqual(["", "", ""]);
    spawn(game, "Forest");
    expect(reading.map((land) => could(game, land))).toEqual(["G", "G", "G"]);
    // Colorless is no color to an Orchard, and a type to a Pool.
    spawn(game, "Wastes", B);
    expect(reading.map((land) => could(game, land))).toEqual(["G", "G", "GC"]);
  });

  it("count each other's every ability, the asking land's own among them: Abundant Growth on an Orchard", () => {
    /** What `land`'s printed ability is offered to make. */
    const own = (game: Game, land: ObjectId): string =>
      game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === land && o.abilityIndex === 0 ? (o.manaColors ?? []) : [])).join("");
    const { game } = table();
    const orchard = spawn(game, "Exotic Orchard");
    spawn(game, "Exotic Orchard", B);
    expect(own(game, orchard)).toBe("");
    // Mine makes any color now, so Bob's could, so my own ability could too.
    game.state.objects[spawn(game, "Abundant Growth")].attachedTo = orchard;
    expect(own(game, orchard)).toBe("WUBRG");
    // A Reflecting Pool is a land you control itself.
    const other = table().game;
    const reflecting = spawn(other, "Reflecting Pool");
    other.state.objects[spawn(other, "Abundant Growth")].attachedTo = reflecting;
    expect(own(other, reflecting)).toBe("WUBRG");
  });

  it("leave with their player: Exotic Orchard and Fellwar Stone make no color of theirs (rule 800.4a)", () => {
    const { game } = table({ players: 3 });
    const orchard = spawn(game, "Exotic Orchard");
    const stone = spawn(game, "Fellwar Stone");
    spawn(game, "Island", B);
    spawn(game, "Forest", C);
    const offered = (): string =>
      game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === stone ? (o.manaColors ?? []) : [])).join("");
    expect([could(game, orchard), offered()]).toEqual(["UG", "UG"]);
    game.concede(C);
    expect([could(game, orchard), offered()]).toEqual(["U", "U"]);
  });

  it("are asked in a moment at a table full of them, where each path from one to another was a question", () => {
    const { game, players } = table({ players: 4 });
    const reading = players.flatMap((player) =>
      ["Exotic Orchard", "Reflecting Pool", "Horizon of Progress", "Cactus Preserve"].map((name) => spawn(game, name, player)),
    );
    spawn(game, "Swamp");
    for (const land of reading) expect(could(game, land)).toBe("B");
    cast(game, toHand(game, "Bad Moon"));
  });
});

describe("a permanent whose player has left the game (rule 800.4a)", () => {
  it("is nobody's to activate, though any player might have: Squallmonger", () => {
    const { game } = table({ players: 3 });
    lands(game, "Wastes", 2);
    const monger = spawn(game, "Squallmonger", C);
    const action = { type: "activate-ability", player: A, source: monger, abilityIndex: 0, targets: [] } as const;
    const offered = (): boolean => game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === monger);
    expect([offered(), game.canDispatch(action)]).toEqual([true, null]);
    game.concede(C);
    expect([offered(), game.canDispatch(action)]).toEqual([false, "that permanent is not on the battlefield"]);
  });
});
