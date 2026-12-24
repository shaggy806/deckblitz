import { describe, expect, it } from "vitest";

import { echoedChoices, type LegalAction } from "../actions.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import { manaValueOfObject } from "../filter.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { printedCardName } from "../state.js";
import { viewFor } from "../view.js";
import {
  A,
  B,
  C,
  activate,
  attack,
  blockOffer,
  cast,
  counters,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  loyalty,
  nextTurn,
  pickTargets,
  ref,
  settle,
  spawn,
  table,
  toExile,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  zone,
} from "./harness.js";

/**
 * Faults in the ways to cast a card, and in what a card being cast is, found
 * when the most played cards were read against their official text and rulings
 * (2026-12-23).
 */
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
/** The ways to cast `card` that `player` is offered now. */
const castsOf = (game: Game, card: ObjectId, player: PlayerId = A): CastOffer[] =>
  game.legalActions(player).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);

describe("Defiler of Vigor: the life may be paid for the green permanent spell being cast", () => {
  /** Alice's Defiler, `n` Forests, and `name` in her hand. */
  const under = (name: string, n: number) => {
    const { game } = table();
    const defiler = spawn(game, "Defiler of Vigor");
    lands(game, "Forest", n);
    return { game, defiler, card: toHand(game, name) };
  };

  it("offers no life on an Adventure's sorcery (rule 715.3b)", () => {
    const { game, card } = under("Lovestruck Beast", 3);
    const offers = castsOf(game, card);
    // The Beast is a green permanent spell; Heart's Desire is a sorcery.
    expect(offers.filter((o) => (o.face ?? 0) === 0).map((o) => o.optionalLife !== undefined).sort()).toEqual([false, true]);
    expect(offers.filter((o) => o.face === 1).map((o) => o.optionalLife)).toEqual([undefined]);
  });

  it("offers it on a prototyped green spell, and not on the colourless one the card is otherwise (rule 718.3b)", () => {
    const { game, defiler, card } = under("Rootwire Amalgam", 1);
    // {1}{G} prototyped: {1} and 2 life pay for it.
    expect(castsOf(game, card).map((o) => [o.prototype, o.optionalLife])).toEqual([[true, [defiler]]]);
    cast(game, card, { prototype: true, optionalLife: [defiler] });
    expect([zone(game, card), life(game)]).toEqual(["battlefield", 18]);
    // Cast whole it's {5} and no colour: nothing to pay life for.
    const whole = under("Rootwire Amalgam", 5);
    expect(castsOf(whole.game, whole.card).filter((o) => o.prototype !== true).map((o) => o.optionalLife)).toEqual([undefined]);
  });

  it("offers it on the green back face of a modal double-faced card (rule 712.11c)", () => {
    // Lisette, Dean of the Root ({2}{G}{G}) is the back of Valentin, Dean of the Vein ({B}).
    const { game, defiler, card } = under("Valentin, Dean of the Vein", 3);
    expect(castsOf(game, card).map((o) => [o.face, o.optionalLife])).toEqual([[1, [defiler]]]);
    cast(game, card, { face: 1, optionalLife: [defiler] });
    expect([zone(game, card), life(game)]).toEqual(["battlefield", 18]);
  });
});

describe("a library's new top card isn't seen until the play that changed it is done (rule 401.5)", () => {
  /** The card on top of alice's library, as `viewer`'s screen shows it. */
  const topSeenBy = (game: Game, viewer: PlayerId): ObjectId | null =>
    viewFor(game.state, game.registry, viewer).revealedLibraryTop[A] ?? null;

  it("Courser of Kruphix: a land played off the top, while its 2 life is asked for (its 2021-03-19 ruling)", () => {
    const { game } = table();
    spawn(game, "Courser of Kruphix");
    const next = toLibrary(game, "Hill Giant");
    const land = toLibrary(game, "Stomping Ground");
    expect([topSeenBy(game, A), topSeenBy(game, B)]).toEqual([land, land]);
    game.dispatch({ type: "play-land", player: A, card: land });
    // Asked before it enters (rule 614.12a), so it is still the card on top.
    expect(game.state.awaiting?.kind).toBe("pay-life-for-untapped");
    expect([topSeenBy(game, A), topSeenBy(game, B)]).toEqual([land, land]);
    settle(game);
    expect([topSeenBy(game, A), topSeenBy(game, B)]).toEqual([next, next]);
  });

  it("Endurance evoked off the top, while the green card to exile is chosen", () => {
    const { game, a } = table();
    spawn(game, "Courser of Kruphix");
    spawn(game, "Vizier of the Menagerie");
    const next = toLibrary(game, "Hill Giant");
    const endurance = toLibrary(game, "Endurance");
    toHand(game, "Grizzly Bears");
    toHand(game, "Llanowar Elves");
    const seen: (ObjectId | null)[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      seen.push(topSeenBy(game, A), topSeenBy(game, B));
      return [eligible[0]];
    };
    cast(game, endurance, { evoke: true, via: "library-top", settle: false });
    game.advanceUntil((s) => s.awaiting === null || s.awaiting.kind !== "choose-from-zone");
    expect(seen).toEqual([null, null]);
    // Cast: its trigger's target and all that follows are chosen with the next card in sight (601.2i).
    expect(zone(game, endurance)).toBe("stack");
    expect(topSeenBy(game, B)).toBe(next);
  });

  it("a card on top that stays there is seen all the while, and so is one a resolution brings up", () => {
    const { game, a } = table();
    spawn(game, "Future Sight");
    const [top, second] = [toLibrary(game, "Hill Giant"), toLibrary(game, "Grizzly Bears")].reverse();
    lands(game, "Mountain", 2);
    toHand(game, "Swamp");
    let seen: ObjectId | null = null;
    a.chooseDiscardsFn = (inHand) => {
      seen = topSeenBy(game, B);
      return [inHand[0].id];
    };
    // From the hand: the discard is asked for with the library untouched.
    const voice = toHand(game, "Tormenting Voice");
    cast(game, voice, { settle: false });
    game.advanceUntil((s) => s.awaiting === null);
    expect(seen).toBe(top);
    settle(game);
    // Its two cards drawn, whatever is third is on top, and shown.
    expect([zone(game, top), zone(game, second)]).toEqual(["hand", "hand"]);
    expect(topSeenBy(game, B)).toBe(game.state.zones.perPlayer[A].library[0]);
  });

  it("an action refused leaves nothing under way", () => {
    const { game } = table();
    spawn(game, "Future Sight");
    const top = toLibrary(game, "Hill Giant");
    expect(() => game.dispatch({ type: "cast-spell", player: A, card: top, targets: [], via: "library-top" })).toThrow();
    expect(game.state.libraryTopsBefore).toBeUndefined();
    expect(topSeenBy(game, B)).toBe(top);
  });
});

describe("a cast made as something resolves is carried out with all that its offer names", () => {
  it("a card spliced onto it is paid for and its text added (rule 702.47a)", () => {
    const { game, a } = table();
    // Reach Through Mists, "Draw a card", an Arcane instant; Glacial Ray, "splice onto Arcane {1}{R}", 2 damage.
    const reach = toExile(game, "Reach Through Mists");
    const ray = toHand(game, "Glacial Ray");
    lands(game, "Mountain", 2);
    a.chooseCastNowFn = (_view, offer) => {
      const way = offer.casts.find((o) => o.splice !== undefined);
      return way === undefined ? null : { type: "cast-spell", player: A, card: reach, targets: [ref(B)], ...echoedChoices(way) };
    };
    game.debugApplyEffect(A, { kind: "cast-now", target: 0, free: true }, [ref(reach)]);
    settle(game);
    expect([zone(game, reach), zone(game, ray), life(game, B)]).toEqual(["graveyard", "hand", 18]);
    expect(game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].tapped)).toHaveLength(2);
  });

  it("the second of two alternative costs is the one paid when it's picked", () => {
    // Force of Will exiled with Jodah out: a blue card and 1 life, or {W}{U}{B}{R}{G}.
    const { game, a } = table();
    const spell = toExile(game, "Force of Will");
    spawn(game, "Jodah, Archmage Eternal");
    for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) spawn(game, land);
    const opt = toHand(game, "Opt");
    const shock = toHand(game, "Shock", B);
    spawn(game, "Mountain", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, shock, { player: B, targets: [ref(A)], settle: false });
    a.chooseCastNowFn = (_view, offer) => {
      expect(offer.casts.map((o) => o.altCostIndex)).toEqual([undefined, 1]);
      return { type: "cast-spell", player: A, card: spell, targets: [ref(shock)], via: "effect", altCost: true, altCostIndex: 1 };
    };
    game.debugApplyEffect(A, { kind: "cast-now", target: 0, free: false }, [ref(spell)]);
    settle(game);
    expect([zone(game, spell), zone(game, shock), zone(game, opt), life(game)]).toEqual(["graveyard", "graveyard", "hand", 20]);
  });
});

describe("one alternative cost to a spell (rule 118.9a)", () => {
  /** Alice's Snapcaster Mage has just given `name` flashback in her graveyard. */
  const flashedBack = (name: string) => {
    const { game, a } = table();
    const card = toGraveyard(game, name);
    pickTargets(a, card);
    enter(game, "Snapcaster Mage");
    return { game, a, card };
  };
  /** The ways a card is offered, by what is paid in its mana cost's place. */
  const instead = (o: CastOffer): string =>
    [o.overload === true && "overload", o.free === true && "free", o.altCost === true && "alternative", o.evoke === true && "evoke"]
      .filter((w) => w !== false)
      .join("+") || "plain";

  it("Snapcaster Mage: no overload on the flashback it gives (its ruling)", () => {
    const { game, card } = flashedBack("Cyclonic Rift");
    const inHand = toHand(game, "Cyclonic Rift");
    lands(game, "Island", 7);
    const bears = spawn(game, "Grizzly Bears", B);
    expect(castsOf(game, inHand).map(instead)).toEqual(["plain", "overload"]);
    expect(castsOf(game, card).map((o) => [o.via, instead(o)])).toEqual([["flashback", "plain"]]);
    expect(game.canDispatch({ type: "cast-spell", player: A, card, via: "flashback", overload: true, targets: [] })).toMatch(/alternative cost/);
    cast(game, card, { via: "flashback", targets: [ref(bears)] });
    expect([zone(game, bears), zone(game, card)]).toEqual(["hand", "exile"]);
  });

  it("nor a cleave or awaken cost: Path of Peril, Part the Waterveil", () => {
    for (const [name, land] of [["Path of Peril", "Swamp"], ["Part the Waterveil", "Island"]] as const) {
      const { game, card } = flashedBack(name);
      lands(game, land, 9);
      lands(game, "Plains", 2);
      expect([name, castsOf(game, card).map(instead)]).toEqual([name, ["plain"]]);
    }
  });

  it("nor \"without paying its mana cost\": Fierce Guardianship beside a commander", () => {
    const { game, card } = flashedBack("Fierce Guardianship");
    game.state.objects[spawn(game, "Craw Wurm")].isCommander = true;
    const inHand = toHand(game, "Fierce Guardianship");
    lands(game, "Island", 1, B);
    const opt = toHand(game, "Opt", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, opt, { player: B, settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    expect(castsOf(game, inHand).map(instead)).toEqual(["free"]);
    expect(castsOf(game, card)).toEqual([]);
    expect(game.canDispatch({ type: "cast-spell", player: A, card, via: "flashback", free: true, targets: [ref(opt)] })).not.toBeNull();
    lands(game, "Island", 3);
    expect(castsOf(game, card).map(instead)).toEqual(["plain"]);
  });

  it("nor its own \"rather than pay this spell's mana cost\": Force of Will flashed back, escaped or foretold", () => {
    const countering = (game: Game): ObjectId => {
      lands(game, "Island", 1, B);
      const opt = toHand(game, "Opt", B);
      game.dispatch({ type: "pass-priority", player: A });
      cast(game, opt, { player: B, settle: false });
      game.dispatch({ type: "pass-priority", player: B });
      return opt;
    };
    const { game, card } = flashedBack("Force of Will");
    toHand(game, "Divination");
    const opt = countering(game);
    expect(castsOf(game, card)).toEqual([]);
    expect(game.canDispatch({ type: "cast-spell", player: A, card, via: "flashback", altCost: true, targets: [ref(opt)] })).toMatch(/alternative cost/);
    lands(game, "Island", 5);
    expect(castsOf(game, card).map(instead)).toEqual(["plain"]);

    const { game: escaping } = table();
    spawn(escaping, "Underworld Breach");
    const force = toGraveyard(escaping, "Force of Will");
    for (const _ of [1, 2, 3]) toGraveyard(escaping, "Shock");
    toHand(escaping, "Divination");
    countering(escaping);
    expect(castsOf(escaping, force)).toEqual([]);
    lands(escaping, "Island", 5);
    expect(castsOf(escaping, force).map((o) => [o.via, instead(o)])).toEqual([["escape", "plain"]]);
  });

  it("but jump-start and retrace are additional costs, so one may go with them (rules 702.133a, 702.81a)", () => {
    // Niv-Mizzet, Supreme gives a two-coloured card in the graveyard jump-start; Jodah's {W}{U}{B}{R}{G} may be paid for it.
    const { game, a } = table();
    spawn(game, "Niv-Mizzet, Supreme");
    spawn(game, "Jodah, Archmage Eternal");
    const helix = toGraveyard(game, "Lightning Helix");
    const shock = toHand(game, "Shock");
    a.chooseDiscardsFn = () => [shock];
    for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) spawn(game, land);
    expect(castsOf(game, helix).map((o) => [o.via, instead(o)])).toEqual([["flashback", "plain"], ["flashback", "alternative"]]);
    cast(game, helix, { via: "flashback", altCost: true, targets: [ref(B)] });
    expect([life(game, B), zone(game, helix), zone(game, shock)]).toEqual([17, "exile", "graveyard"]);
    expect(game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].tapped)).toHaveLength(5);

    // Six: nonland permanent cards in the graveyard have retrace on your turn, evoke and all.
    const { game: six } = table();
    spawn(six, "Six");
    const mulldrifter = toGraveyard(six, "Mulldrifter");
    toHand(six, "Forest");
    lands(six, "Island", 3);
    const before = hand(six).length;
    expect(castsOf(six, mulldrifter).map((o) => [o.via, instead(o)])).toEqual([["retrace", "evoke"]]);
    cast(six, mulldrifter, { via: "retrace", evoke: true });
    // A land discarded, two cards drawn, and it's sacrificed.
    expect([zone(six, mulldrifter), hand(six).length - before]).toEqual(["graveyard", 1]);
  });

  it("a freerunning cost paid with jump-start: the card is exiled all the same (rule 702.133a)", () => {
    const { game, a } = table();
    const wurm = spawn(game, "Craw Wurm");
    game.state.objects[wurm].isCommander = true;
    // Eagle Vision, {4}{U}: "Freerunning {1}{U}. Draw three cards."
    const vision = toGraveyard(game, "Eagle Vision");
    game.debugApplyEffect(A, { kind: "grant-graveyard-keyword", target: 0, grant: { keyword: "jump-start", cost: "mana-cost" } }, [ref(vision)]);
    lands(game, "Island", 2);
    expect(castsOf(game, vision)).toEqual([]);
    attack(game, a, [wurm]);
    expect(castsOf(game, vision).map((o) => [o.viaText, o.altCostText])).toEqual([["jump-start, discarding a card", "freerunning {1}{U}"]]);
    const before = hand(game).length;
    cast(game, vision, echoedChoices(castsOf(game, vision)[0]));
    expect([zone(game, vision), hand(game).length - before]).toEqual(["exile", 2]);
  });

  it("the back half of an aftermath card is cast for its mana cost, or Jodah's (rule 702.127a)", () => {
    const { game } = table();
    spawn(game, "Jodah, Archmage Eternal");
    const card = toGraveyard(game, "Commit // Memory");
    for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) spawn(game, land);
    // Memory is {4}{U}{U}: five lands pay only {W}{U}{B}{R}{G}.
    expect(castsOf(game, card).map((o) => [o.via, instead(o)])).toEqual([["aftermath", "alternative"]]);
  });

  it("two can't be named together", () => {
    const { game } = table();
    lands(game, "Island", 7);
    const rift = toHand(game, "Cyclonic Rift");
    expect(game.canDispatch({ type: "cast-spell", player: A, card: rift, overload: true, free: true, targets: [] })).toMatch(/only one alternative cost/);
  });
});

describe("a cost equal to a spell's mana cost is its prototype's when it's cast prototyped (rule 718.3b)", () => {
  it("Herigast's emerge and Henzie's blitz for Rust Goliath, {10} or {3}{G}{G}", () => {
    const { game } = table();
    spawn(game, "Herigast, Erupting Nullkite");
    spawn(game, 'Henzie "Toolbox" Torre');
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Forest", 3);
    const goliath = toHand(game, "Rust Goliath");
    const mine = () => castsOf(game, goliath).filter((o) => o.emergeSacrifice === undefined || o.emergeSacrifice.object === bears);
    // {3}{G}{G} less the Bears' {2}: three Forests.
    expect(mine().map((o) => [o.via, o.prototype === true])).toEqual([["emerge", true]]);
    lands(game, "Forest", 2);
    expect(mine().map((o) => [o.via, o.prototype === true])).toEqual([[undefined, true], ["blitz", true], ["emerge", true]]);
    cast(game, goliath, { via: "blitz", prototype: true });
    expect([zone(game, goliath), keywords(game, goliath).has("haste")]).toEqual(["battlefield", true]);
  });
});

describe("\"you may cast that card\" as something resolves: for any alternative cost it could be cast for (Chandra's ruling)", () => {
  /** Alice's Chandra, Torch of Defiance ticks up onto `name`, `n` of `land` untapped; what she is offered, by its words. */
  const ticked = (name: string, land: string, n: number, board: (game: Game) => void = () => {}) => {
    const { game, a } = table();
    const chandra = spawn(game, "Chandra, Torch of Defiance");
    lands(game, land, n);
    board(game);
    const card = toLibrary(game, name);
    let offered: CastOffer[] = [];
    let take = 0;
    a.chooseCastNowFn = (_view, offer) => {
      offered = [...offer.casts];
      const way = offer.casts[take];
      return way === undefined ? null : castOf(way);
    };
    return { game, a, card, chandra, offered: () => offered, pick: (i: number) => (take = i) };
  };
  /** An offer taken as it stands, its first choice of each thing it asks. */
  const castOf = (o: CastOffer) => ({
    type: "cast-spell" as const,
    player: A,
    card: o.card,
    targets: [],
    ...echoedChoices(o),
    ...(o.sacrifice !== undefined ? { sacrifice: o.sacrifice.choices[0] } : {}),
  });

  it("Fury: evoked, a red card exiled from the hand", () => {
    const t = ticked("Fury", "Mountain", 2, (game) => toHand(game, "Shock"));
    loyalty(t.game, t.chandra, 1);
    expect(t.offered().map((o) => [o.via, o.evoke, o.altCostText])).toEqual([["effect", true, "exile a red card from your hand"]]);
    expect(graveyard(t.game).map((id) => t.game.state.objects[id].cardName)).toEqual(["Fury"]);
    expect(life(t.game, B)).toBe(20);
  });

  it("Elder Deep-Fiend: for its emerge cost, each creature's mana value off", () => {
    let wurm!: ObjectId;
    const t = ticked("Elder Deep-Fiend", "Island", 3, (game) => {
      wurm = spawn(game, "Craw Wurm"); // {4}{G}{G}, so {5}{U}{U} less {6}, no lower than {U}{U}
      spawn(game, "Memnite");
    });
    loyalty(t.game, t.chandra, 1);
    expect(t.offered().map((o) => [o.altCostText, o.emergeSacrifice?.object])).toEqual([["emerge {5}{U}{U}", wurm]]);
    expect([zone(t.game, t.card), zone(t.game, wurm)]).toEqual(["battlefield", "graveyard"]);
  });

  it("a dash, blitz, impending or freerunning cost, each with what it says of the permanent", () => {
    // Mardu Scout, dash {1}{R}; its {R}{R} is out of two Wastes' reach.
    const dash = ticked("Zurgo Bellstriker", "Mountain", 2);
    dash.pick(1);
    loyalty(dash.game, dash.chandra, 1);
    expect(dash.offered().map((o) => o.altCostText)).toEqual([undefined, "dash {1}{R}"]);
    expect([zone(dash.game, dash.card), keywords(dash.game, dash.card).has("haste")]).toEqual(["battlefield", true]);

    const impending = ticked("Overlord of the Boilerbilges", "Mountain", 4);
    loyalty(impending.game, impending.chandra, 1);
    expect(impending.offered().map((o) => o.altCostText)).toEqual(["impending {2}{R}{R}"]);
    expect(counters(impending.game, impending.card, "time")).toBe(4);
  });

  it("and the same from exile under a permission to play it: emerge and impending were from the hand alone", () => {
    const { game } = table();
    lands(game, "Island", 4);
    lands(game, "Mountain", 2);
    const wurm = spawn(game, "Craw Wurm");
    const [fiend, overlord] = ["Elder Deep-Fiend", "Overlord of the Boilerbilges"].map((name) => {
      const card = toExile(game, name);
      game.debugApplyEffect(A, { kind: "grant-play", cards: 0, duration: "end-of-turn" }, [ref(card)]);
      return card;
    });
    expect(castsOf(game, fiend).map((o) => [o.via, o.altCostText, o.emergeSacrifice?.object])).toEqual([["impulse", "emerge {5}{U}{U}", wurm]]);
    expect(castsOf(game, overlord).map((o) => o.altCostText)).toEqual([undefined, "impending {2}{R}{R}"]);
    cast(game, fiend, { ...echoedChoices(castsOf(game, fiend)[0]), sacrifice: wurm });
    expect([zone(game, fiend), zone(game, wurm), game.state.objects[fiend].castVia]).toEqual(["battlefield", "graveyard", "emerge"]);
  });

  it("and from a graveyard under the permission the cast names, where another would have it cast free", () => {
    const { game } = table();
    spawn(game, "Muldrotha, the Gravetide");
    lands(game, "Island", 2);
    const wurm = spawn(game, "Craw Wurm");
    const fiend = toGraveyard(game, "Elder Deep-Fiend");
    game.debugApplyEffect(A, { kind: "grant-play", cards: 0, free: true, duration: "end-of-turn" }, [ref(fiend)]);
    const emerging = castsOf(game, fiend).filter((o) => o.emergeSacrifice?.object === wurm);
    expect(emerging.map((o) => o.graveyardGrant?.asType)).toEqual(["creature"]);
    cast(game, fiend, { ...echoedChoices(emerging[0]), sacrifice: wurm });
    expect([zone(game, fiend), zone(game, wurm)]).toEqual(["battlefield", "graveyard"]);
  });

  it("face down for {3}, a card with morph, a land card too (rule 702.37c), and not where it's to be cast free", () => {
    for (const name of ["Exalted Angel", "Zoetic Cavern"]) {
      const t = ticked(name, "Mountain", 3);
      loyalty(t.game, t.chandra, 1);
      expect([name, t.offered().map((o) => o.via)]).toEqual([name, ["face-down"]]);
      expect([zone(t.game, t.card), t.game.state.objects[t.card].faceDown?.kind, life(t.game, B)]).toEqual(["battlefield", "morph", 20]);
    }
    const { game, a } = table();
    const angel = toExile(game, "Exalted Angel");
    lands(game, "Mountain", 3);
    let ways: readonly (string | undefined)[] = [];
    a.chooseCastNowFn = (_view, offer) => {
      ways = offer.casts.map((o) => o.via);
      return null;
    };
    game.debugApplyEffect(A, { kind: "cast-now", target: 0, free: true }, [ref(angel)]);
    settle(game);
    expect(ways).toEqual(["effect"]);
  });
});

describe("additional costs are paid on a free cast too (rule 118.9d)", () => {
  it("Ugin, Eye of the Storms: Everflowing Chalice found by his −11 may be multikicked (his ruling)", () => {
    const { game, a } = table();
    const ugin = spawn(game, "Ugin, Eye of the Storms");
    const chalice = toLibrary(game, "Everflowing Chalice");
    const relic = toLibrary(game, "Skyclave Relic");
    lands(game, "Wastes", 6);
    a.chooseFromZoneFn = (_view, eligible) => [chalice, relic].filter((id) => eligible.includes(id));
    loyalty(game, ugin, -11, { atLeast: 11 });
    expect([zone(game, chalice), zone(game, relic)]).toEqual(["exile", "exile"]);
    expect(castsOf(game, chalice).map((o) => [o.free, o.kickCount ?? 0])).toEqual([[true, 0], [true, 1], [true, 2], [true, 3]]);
    expect(castsOf(game, relic).map((o) => [o.free, o.kicked === true])).toEqual([[true, false], [true, true]]);
    cast(game, chalice, { via: "impulse", free: true, kicked: true, kickCount: 1 });
    expect(counters(game, chalice, "charge")).toBe(1);
    cast(game, relic, { via: "impulse", free: true, kicked: true });
    // Indestructible, and it made two tokens of itself.
    expect(tokensNamed(game, "Skyclave Relic")).toBe(2);
    expect(game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].tapped && game.state.objects[id].cardName === "Wastes")).toHaveLength(5);
  });

  it("from the hand as well: Yusri's free spells", () => {
    const { game } = table();
    game.debugApplyEffect(A, { kind: "player-effect", duration: "end-of-turn", castFromHandFree: {} } as never, []);
    const chalice = toHand(game, "Everflowing Chalice");
    lands(game, "Wastes", 2);
    expect(castsOf(game, chalice).map((o) => [o.free === true, o.kickCount ?? 0])).toEqual([[false, 0], [false, 1], [true, 0], [true, 1]]);
  });
});

describe("the X of a cast trigger is the spell's as the ability resolves", () => {
  /** Alice casts `name` for X = 4 with Unbound Flourishing out, whose trigger resolves first or last of two. */
  const played = (name: string, lands_: readonly [string, number][], doubledFirst: boolean, board: (game: Game) => void = () => {}) => {
    const { game, a } = table();
    game.state.ordersOwnTriggers = [A];
    spawn(game, "Unbound Flourishing");
    board(game);
    for (const [land, n] of lands_) lands(game, land, n);
    const spell = toHand(game, name);
    a.orderTriggersFn = (_view, triggers) => {
      const doubling = triggers.findIndex((t) => t.cardName === "Unbound Flourishing");
      const rest = triggers.map((_t, i) => i).filter((i) => i !== doubling);
      // In the order they resolve.
      return doubledFirst ? [doubling, ...rest] : [...rest, doubling];
    };
    const before = { hand: hand(game).length - 1, life: life(game) };
    cast(game, spell, { x: 4 });
    return { game, spell, drew: hand(game).length - before.hand, gained: life(game) - before.life };
  };

  it("Hydroid Krasis: X doubled before or after its trigger resolves (Unbound Flourishing's ruling)", () => {
    const krasis = (first: boolean) => {
      const { game, spell, drew, gained } = played("Hydroid Krasis", [["Forest", 3], ["Island", 3]], first);
      return [drew, gained, counters(game, spell)];
    };
    expect([krasis(false), krasis(true)]).toEqual([[2, 2, 8], [4, 4, 8]]);
  });

  it("Zaxara, the Exemplary: her Hydra has as many counters", () => {
    const hydra = (first: boolean) => {
      const { game } = played("Hangarback Walker", [["Wastes", 8]], first, (g) => void spawn(g, "Zaxara, the Exemplary"));
      const token = Object.values(game.state.objects).find((o) => o.isToken === true && o.zone === "battlefield")!;
      return counters(game, token.id);
    };
    expect([hydra(false), hydra(true)]).toEqual([4, 8]);
  });
});

describe("a permission takes a card as the spell it would be cast as (rule 601.3e)", () => {
  /** The ways `card` is offered from where it is: what it's cast for, and as which type. */
  const ways = (game: Game, card: ObjectId): readonly (readonly [string, string | undefined])[] =>
    castsOf(game, card).map((o) => [o.via === "face-down" ? "face down" : (o.overloadKeyword ?? "plain"), o.graveyardGrant?.asType] as const);

  it("Muldrotha, the Gravetide: cast bestowed, a card is the turn's enchantment spell and never its creature spell (rule 702.103d)", () => {
    const { game } = table();
    spawn(game, "Muldrotha, the Gravetide");
    lands(game, "Forest", 12);
    const bears = spawn(game, "Grizzly Bears");
    const satyr = toGraveyard(game, "Boon Satyr");
    const rancor = toGraveyard(game, "Rancor");
    // An enchantment creature is either; bestowed, the one alone.
    expect(ways(game, satyr)).toEqual([["plain", "creature"], ["plain", "enchantment"], ["bestow", "enchantment"]]);
    const { via, graveyardGrant } = castsOf(game, rancor)[0];
    cast(game, rancor, { via, graveyardGrant, targets: [ref(bears)] });
    expect(ways(game, satyr)).toEqual([["plain", "creature"]]);
    const asCreature = { via: "graveyard-permission", graveyardGrant: { ...graveyardGrant!, asType: "creature" } } as const;
    expect(game.canDispatch({ type: "cast-spell", player: A, card: satyr, targets: [ref(bears)], overload: true, ...asCreature })).not.toBeNull();
    cast(game, satyr, asCreature);
    expect(zone(game, satyr)).toBe("battlefield");
  });

  it("Muldrotha: a land card with morph is played as the land, or cast face down as the creature spell (rules 702.37c, 601.3e)", () => {
    const { game } = table();
    spawn(game, "Muldrotha, the Gravetide");
    lands(game, "Wastes", 3);
    const cavern = toGraveyard(game, "Zoetic Cavern");
    expect(ways(game, cavern)).toEqual([["face down", "creature"]]);
    expect(game.legalActions(A).some((o) => o.kind === "play-land" && o.card === cavern)).toBe(true);
    const { via, graveyardGrant } = castsOf(game, cavern)[0];
    cast(game, cavern, { via, graveyardGrant });
    expect([zone(game, cavern), game.state.objects[cavern].faceDown?.kind]).toEqual(["battlefield", "morph"]);
  });

  it("Chainer, Nightmare Adept: a noncreature card with morph cast face down is a creature spell", () => {
    const { game } = table();
    const chainer = spawn(game, "Chainer, Nightmare Adept");
    lands(game, "Swamp", 8);
    const angel = toGraveyard(game, "Exalted Angel");
    const wheel = toGraveyard(game, "Whetwheel");
    toHand(game, "Swamp");
    activate(game, chainer);
    expect([ways(game, angel), ways(game, wheel)]).toEqual([[["face down", undefined]], [["face down", undefined]]]);
    cast(game, wheel, { via: "face-down" });
    expect(game.state.objects[wheel].faceDown?.kind).toBe("morph");
    // "This turn, a creature spell": it was that one.
    expect(ways(game, angel)).toEqual([]);
  });

  it("so is a land card with morph off the top of the library, and out of exile", () => {
    const { game } = table();
    spawn(game, "Vizier of the Menagerie");
    lands(game, "Wastes", 3);
    const cavern = toLibrary(game, "Zoetic Cavern");
    expect(ways(game, cavern)).toEqual([["face down", undefined]]);
    cast(game, cavern, { via: "face-down" });
    expect(zone(game, cavern)).toBe("battlefield");

    const { game: lit } = table();
    lands(lit, "Mountain", 6);
    const exiled = [toLibrary(lit, "Zoetic Cavern"), toLibrary(lit, "Forest")];
    cast(lit, toHand(lit, "Light Up the Stage"));
    expect(exiled.map((id) => zone(lit, id))).toEqual(["exile", "exile"]);
    expect(exiled.map((id) => ways(lit, id))).toEqual([[["face down", undefined]], []]);
  });

  it("but a permission over \"the nonland cards exiled this way\" is asked of the card as it lies there", () => {
    const { game } = table();
    lands(game, "Wastes", 3);
    const [cavern, wheel] = ["Zoetic Cavern", "Whetwheel"].map((name) => toExile(game, name));
    game.debugApplyEffect(A, { kind: "grant-play", cards: 0, filter: { notTypes: ["land"] }, duration: "end-of-turn" }, [ref(cavern)]);
    game.debugApplyEffect(A, { kind: "grant-play", cards: 0, filter: { notTypes: ["land"] }, duration: "end-of-turn" }, [ref(wheel)]);
    expect([ways(game, cavern), ways(game, wheel)]).toEqual([[], [["face down", undefined]]]);
  });
});

describe("an Adventure's controller exiles it as it resolves, and may play the card from there (rule 715.3d)", () => {
  it("Dauthi Voidwalker: Stomp cast from another player's Bonecrusher Giant leaves the Giant to its caster", () => {
    const { game, b } = table();
    const dauthi = spawn(game, "Dauthi Voidwalker");
    const giant = toHand(game, "Bonecrusher Giant", B);
    b.chooseDiscardsFn = () => [giant];
    game.debugApplyEffect(B, { kind: "discard", target: "you", amount: 1 }, []);
    settle(game);
    activate(game, dauthi);
    cast(game, giant, { via: "impulse", free: true, face: 1, targets: [ref(B)] });
    expect([life(game, B), zone(game, giant)]).toEqual([18, "exile"]);
    lands(game, "Mountain", 3);
    lands(game, "Mountain", 3, B);
    expect(castsOf(game, giant).map((o) => [o.via, o.cardName])).toEqual([["adventure", "Bonecrusher Giant"]]);
    // For as long as it remains exiled: on later turns too, and never its owner.
    nextTurn(game);
    expect(castsOf(game, giant, B)).toEqual([]);
    nextTurn(game);
    cast(game, giant, { via: "adventure", face: 0 });
    expect([zone(game, giant), game.state.objects[giant].controller, game.state.objects[giant].owner]).toEqual(["battlefield", A, B]);
  });

  it("a land with one: Midgar, City of Mako is the land play of whoever cast Reactor Raid", () => {
    const { game } = table();
    const midgar = toExile(game, "Midgar, City of Mako", B);
    game.debugApplyEffect(A, { kind: "grant-play", cards: 0, play: true, duration: "end-of-turn" }, [ref(midgar)]);
    lands(game, "Swamp", 3);
    cast(game, midgar, { via: "impulse", face: 1 });
    expect(zone(game, midgar)).toBe("exile");
    const plays = (player: PlayerId) => game.legalActions(player).filter((o) => o.kind === "play-land" && o.card === midgar).length;
    expect(plays(A)).toBe(1);
    nextTurn(game);
    expect(plays(B)).toBe(0);
    nextTurn(game);
    game.dispatch({ type: "play-land", player: A, card: midgar, face: 0 });
    settle(game);
    expect([zone(game, midgar), game.state.objects[midgar].controller]).toEqual(["battlefield", A]);
  });
});

describe("a card given flashback twice has both (Snapcaster Mage's ruling)", () => {
  it("Archmage's Newt's {0} and Snapcaster Mage's mana cost: either may be paid", () => {
    const { game, a } = table();
    const newt = spawn(game, "Archmage's Newt");
    spawn(game, "Craw Wurm");
    const divination = toGraveyard(game, "Divination");
    activate(game, newt, 0); // saddled
    pickTargets(a, divination);
    attack(game, a, [newt]);
    const costs = () => castsOf(game, divination).map((o) => o.manaCost);
    expect(costs()).toEqual(["{0}"]);
    enter(game, "Snapcaster Mage"); // its one possible target
    // No land to pay {2}{U} with: the {0} is still there.
    expect(costs()).toEqual(["{0}"]);
    lands(game, "Island", 3);
    expect(costs()).toEqual(["{0}", "{2}{U}"]);
    const [free] = castsOf(game, divination);
    cast(game, divination, { via: "flashback", graveyardGrant: free.graveyardGrant });
    expect([zone(game, divination), hand(game).length >= 2]).toEqual(["exile", true]);
    expect(game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].cardName === "Island" && game.state.objects[id].tapped)).toEqual([]);
  });

  it("two at one cost are one way to cast it, and they end together as the turn does", () => {
    const { game, a } = table();
    const shock = toGraveyard(game, "Shock");
    pickTargets(a, shock);
    enter(game, "Snapcaster Mage");
    enter(game, "Snapcaster Mage");
    lands(game, "Mountain", 1);
    expect([game.state.objects[shock].grantedFlashbacks?.length, castsOf(game, shock).length]).toEqual([2, 1]);
    nextTurn(game);
    expect(game.state.objects[shock].grantedFlashbacks).toBeUndefined();
  });
});

describe("the mana value of a copy of a back face (rule 202.3b)", () => {
  it("Void Winnower: a Clone of Insectile Aberration has mana value 0, and Delver itself transformed has 1", () => {
    const { game, a, b } = table();
    const delver = spawn(game, "Delver of Secrets", B);
    game.debugApplyEffect(B, { kind: "transform", target: 0 }, [ref(delver)]);
    toStep(game, "precombat-main", B);
    lands(game, "Island", 4, B);
    const clone = toHand(game, "Clone", B);
    b.chooseCopyFn = () => delver;
    cast(game, clone, { player: B });
    expect([delver, clone].map((id) => printedCardName(game.state.objects[id]))).toEqual(["Insectile Aberration", "Insectile Aberration"]);
    expect([delver, clone].map((id) => manaValueOfObject(game.registry, game.state.objects[id]))).toEqual([1, 0]);
    // "Your opponents can't block with creatures with even mana values": zero is even.
    spawn(game, "Void Winnower");
    nextTurn(game);
    const { eligible } = blockOffer(game, a, [spawn(game, "Serra Angel")]);
    expect(eligible.map((o) => o.blocker)).toEqual([delver]);
  });
});

describe("\"from among the nonland cards exiled this way\"", () => {
  it("Etali, Primal Conqueror: a land card isn't one, whatever its Adventure is (rule 715.4)", () => {
    const { game } = table();
    // Alice exiles Midgar, City of Mako on the way to Grizzly Bears, Bob a Hill Giant.
    toLibrary(game, "Grizzly Bears", A);
    const midgar = toLibrary(game, "Midgar, City of Mako", A);
    toLibrary(game, "Hill Giant", B);
    enter(game, "Etali, Primal Conqueror", A, { settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "cast-now");
    expect(zone(game, midgar)).toBe("exile");
    const awaiting = game.state.awaiting;
    expect(awaiting?.kind === "cast-now" && awaiting.offers.map((o) => o.cardName)).toEqual(["Grizzly Bears", "Hill Giant"]);
  });

  it("no effect whose text says so offers a land card's Adventure", () => {
    const says = /from among (the|those) nonland cards|if it's a nonland card, you may cast it/i;
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      [def.text ?? "", ...(def.triggered ?? []).map((t) => t.text ?? "")].some((text) => says.test(text)) &&
      JSON.stringify([def.effect, def.triggered, def.activated, def.castModal]).match(/\{"kind":"cast-now"[^{}]*"from":"exiled-this-way"[^{}]*\}/) !== null
        ? [def.name]
        : [],
    );
    expect(wrong).toEqual([]);
  });
});

describe("\"from anywhere other than their hand\": another player's hand is elsewhere", () => {
  /** Bob, at a table of three, may play from Carol's hand this turn, and casts her `name`. */
  const fromCarols = (name: string, board: (game: Game) => void) => {
    const { game, b } = table({ players: 3 });
    board(game);
    lands(game, "Mountain", 1, B);
    spawn(game, "Sen Triplets", B);
    pickTargets(b, C);
    const card = toHand(game, name, C);
    toStep(game, "precombat-main", B);
    return { game, card };
  };

  it("Ghostly Pilferer draws for it, and not for one from the caster's own", () => {
    const { game, card } = fromCarols("Shock", (g) => void spawn(g, "Ghostly Pilferer"));
    const before = hand(game).length;
    cast(game, card, { player: B, targets: [ref(C)], via: "other-hand" });
    expect([life(game, C), hand(game).length - before]).toEqual([18, 1]);
    lands(game, "Mountain", 1, B);
    cast(game, toHand(game, "Shock", B), { player: B, targets: [ref(C)] });
    expect([life(game, C), hand(game).length - before]).toEqual([16, 1]);
  });

  it("Possibility Storm (\"from their hand\") leaves it alone", () => {
    const { game, card } = fromCarols("Shock", (g) => void spawn(g, "Possibility Storm"));
    cast(game, card, { player: B, targets: [ref(C)], via: "other-hand" });
    expect([life(game, C), zone(game, card)]).toEqual([18, "graveyard"]);
  });

  it("\"from your graveyard\" is the caster's own too, and \"from a graveyard\" anyone's", () => {
    const { game, a } = table();
    a.chooseCastNowFn = (_view, offer) => ({ type: "cast-spell", player: A, card: offer.casts[0].card, targets: [ref(B)], ...echoedChoices(offer.casts[0]) });
    spawn(game, "Secrets of the Dead"); // Whenever you cast a spell from your graveyard, draw a card.
    spawn(game, "River Kelpie"); // Whenever a player casts a spell from a graveyard, draw a card.
    const theirs = toGraveyard(game, "Shock", B);
    lands(game, "Swamp", 5);
    const before = hand(game).length;
    // Memory Plunder: "You may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost."
    cast(game, toHand(game, "Memory Plunder"), { targets: [ref(theirs)] });
    expect([zone(game, theirs), hand(game).length - before]).toEqual(["graveyard", 1]);
  });
});
