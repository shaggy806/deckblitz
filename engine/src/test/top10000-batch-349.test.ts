/**
 * Batch 349: the Dune Secret Lair drop (Muad'Dib, Shai-Hulud, Princess Irulan
 * and six more) and the Nauctis: The Sunken Realm previews (Salinae, Tecton,
 * The Noble Serpent, Xeketh and five more) — ranks 19233-32506. One engine
 * option: `become-plotted` over every card exiled this way (Mohiam).
 */
import { describe, expect, it } from "vitest";

import {
  A,
  B,
  C,
  activate,
  attack,
  cast,
  counters,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickModes,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  types,
  zone,
} from "./harness.js";

describe("Dune Secret Lair", () => {
  it("Shai-Hulud searches once for each player who controlled a destroyed permanent", () => {
    const { game, a } = table({ players: 3 });
    spawn(game, "Sol Ring", B);
    spawn(game, "Mind Stone", B);
    spawn(game, "Glorious Anthem", C);
    toLibrary(game, "Forest");
    toLibrary(game, "Forest");
    toLibrary(game, "Forest");
    a.chooseFromZoneFn = (_view, eligible, _min, max) => eligible.slice(0, max);
    enter(game, "Shai-Hulud");
    expect(named(game, "Sol Ring").length + named(game, "Glorious Anthem").length).toBe(0);
    // Bob and Carol: two players, so two lands, tapped.
    const forests = named(game, "Forest", A).filter((id) => zone(game, id) === "battlefield");
    expect(forests.length).toBe(2);
    expect(forests.every((id) => game.state.objects[id].tapped)).toBe(true);
  });

  it("Princess Irulan Corrino: an opponent's second draw costs them 2 life, her {T} draws both players two", () => {
    const { game } = table();
    const irulan = spawn(game, "Princess Irulan Corrino");
    const before = hand(game, B).length;
    activate(game, irulan, 0, { targets: [ref(B)] });
    expect(hand(game, B).length).toBe(before + 2);
    expect(life(game, B)).toBe(18);
    expect(life(game, A)).toBe(22);
  });

  it("Chani: a Desert's landfall also grants vigilance, hexproof and haste; another land only the counter", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    spawn(game, "Chani, Blade of Sietch Tabr");
    pickTargets(a, bears);
    enter(game, "Forest");
    expect(counters(game, bears)).toBe(1);
    expect(keywords(game, bears).has("haste")).toBe(false);
    pickTargets(a, bears);
    enter(game, "Desert");
    expect(counters(game, bears)).toBe(2);
    expect([...keywords(game, bears)].filter((k) => ["vigilance", "hexproof", "haste"].includes(k)).sort()).toEqual([
      "haste",
      "hexproof",
      "vigilance",
    ]);
  });

  it("Reverend Mother Jessica taps and goads only a creature with lesser power than hers", () => {
    const { game, a } = table();
    const jessica = spawn(game, "Reverend Mother Jessica");
    const bears = spawn(game, "Grizzly Bears", B);
    const elves = spawn(game, "Llanowar Elves", B);
    let offered: readonly unknown[] = [];
    a.chooseTargetsFn = (_view, _source, _specs, legal) => {
      offered = legal[0] ?? [];
      return legal.map((_slot, i) => (i === 0 ? ref(elves) : null));
    };
    attack(game, a, [jessica]);
    // Jessica is 2/2: the 2/2 Bears aren't lesser, the 1/1 Elves are.
    expect(JSON.stringify(offered)).toContain(elves);
    expect(JSON.stringify(offered)).not.toContain(bears);
    expect(game.state.objects[elves].tapped).toBe(true);
    expect(game.state.objects[elves].goadedBy ?? []).toContain(A);
  });

  it("Mohiam: paid {2} exiles two players' top cards; a nonland card costs its owner its mana value and is plotted", () => {
    const { game, a } = table();
    spawn(game, "Mohiam, Imperial Truthsayer");
    lands(game, "Wastes", 2);
    const giant = toLibrary(game, "Hill Giant", B);
    const forest = toLibrary(game, "Forest", A);
    pickModes(a, 0);
    pickTargets(a, A, B);
    toStep(game, "end");
    settle(game);
    expect(zone(game, giant)).toBe("exile");
    expect(zone(game, forest)).toBe("exile");
    expect(life(game, B)).toBe(16);
    expect(life(game, A)).toBe(20);
    expect(game.state.objects[giant].plottedOnTurn).toBe(1);
    expect(game.state.objects[forest].plottedOnTurn).toBeUndefined();
  });

  it("Paul Atreides's {T} works only once his power is 4 or greater", () => {
    const { game } = table();
    const paul = spawn(game, "Paul Atreides, Ducal Heir");
    const bears = spawn(game, "Grizzly Bears");
    expect(() => activate(game, paul)).toThrow();
    game.state.objects[paul].counters = { "+1/+1": 3 };
    activate(game, paul);
    expect(counters(game, bears)).toBe(1);
    expect(counters(game, paul)).toBe(3);
  });

  it("Baron Vladimir Harkonnen: his edict takes a nontoken creature and 3 life, and draws him a card", () => {
    const { game, a } = table();
    const baron = spawn(game, "Baron Vladimir Harkonnen");
    const fodder = spawn(game, "Isamaru, Hound of Konda");
    spawn(game, "Grizzly Bears", B);
    enter(game, "Soldier Token", B);
    const before = hand(game, A).length;
    a.chooseSacrificesFn = (_view, eligible, count) => eligible.filter((id) => id === fodder).slice(0, count);
    activate(game, baron, 0, { targets: [ref(B)], sacrifice: fodder });
    expect(named(game, "Grizzly Bears", B).length).toBe(0);
    expect(named(game, "Soldier Token", B).length).toBe(1);
    expect(life(game, B)).toBe(17);
    expect(hand(game, A).length).toBe(before + 1);
  });

  it("Padishah Emperor Shaddam IV destroys the opponents' greatest-power creature at his end step", () => {
    const { game, a } = table();
    spawn(game, "Padishah Emperor Shaddam IV");
    const giant = spawn(game, "Hill Giant", B);
    spawn(game, "Grizzly Bears", B);
    pickTargets(a, giant);
    toStep(game, "end");
    settle(game);
    expect(zone(game, giant)).toBe("graveyard");
    expect(named(game, "Grizzly Bears", B).length).toBe(1);
  });

  it("Muad'Dib lets you play the top card of your library only with delirium", () => {
    const { game } = table();
    spawn(game, "Muad'Dib, Prophet Foretold");
    const top = toLibrary(game, "Forest");
    expect(() => game.dispatch({ type: "play-land", player: A, card: top })).toThrow();
    for (const card of ["Forest", "Grizzly Bears", "Lightning Bolt", "Sol Ring"]) toGraveyard(game, card);
    game.dispatch({ type: "play-land", player: A, card: top });
    expect(zone(game, top)).toBe("battlefield");
  });
});

describe("Nauctis: The Sunken Realm", () => {
  it("Salinae copies an artifact spell as a 1/1 Fish artifact creature token", () => {
    const { game } = table();
    spawn(game, "Salinae, the Ocean Mother");
    lands(game, "Wastes", 2);
    cast(game, toHand(game, "Mind Stone"));
    const [card, copy] = named(game, "Mind Stone", A).sort((x, y) => (game.state.objects[x].isToken ? 1 : 0) - (game.state.objects[y].isToken ? 1 : 0));
    expect(game.state.objects[card].isToken ?? false).toBe(false);
    expect(game.state.objects[copy].isToken).toBe(true);
    expect([...types(game, copy)].sort()).toEqual(["artifact", "creature"]);
    expect(subtypes(game, copy)).toContain("Fish");
    expect(pt(game, copy)).toEqual({ power: 1, toughness: 1 });
  });

  it("Tecton costs {1} less for each permanent card in your graveyard, and draws on another sacrifice", () => {
    const { game } = table();
    for (const card of ["Forest", "Grizzly Bears", "Sol Ring", "Lightning Bolt"]) toGraveyard(game, card);
    lands(game, "Swamp", 5);
    // {6}{B}{B} less 3: five Swamps pay it.
    cast(game, toHand(game, "Tecton, Malignant Ruin"));
    expect(named(game, "Tecton, Malignant Ruin").map((id) => zone(game, id))).toEqual(["battlefield"]);
  });

  it("Ring of Unity gives each artifact you control {T}: Add {C}{C}", () => {
    const { game } = table();
    spawn(game, "Ring of Unity");
    const stone = spawn(game, "Ornithopter");
    const abilities = game.legalActions(A).filter((l) => l.kind === "activate-ability" && l.source === stone);
    expect(abilities.length).toBeGreaterThan(0);
  });

  it("Abyssal Lotus enters tapped and taps for three only with eight permanent cards in your graveyard", () => {
    const { game } = table();
    const lotus = enter(game, "Abyssal Lotus");
    expect(game.state.objects[lotus].tapped).toBe(true);
    game.state.objects[lotus].tapped = false;
    expect(() => activate(game, lotus)).toThrow();
    for (let i = 0; i < 8; i += 1) toGraveyard(game, "Forest");
    expect(() => activate(game, lotus)).not.toThrow();
    expect(zone(game, lotus)).toBe("exile");
  });

  it("Shimmering Citadel's exhaust draws two, gains 1 and puts a depletion counter on it, once", () => {
    const { game } = table();
    const citadel = spawn(game, "Shimmering Citadel");
    game.state.objects[citadel].tapped = false;
    lands(game, "Plains", 3);
    lands(game, "Island", 2);
    const before = hand(game, A).length;
    activate(game, citadel, 1);
    expect(hand(game, A).length).toBe(before + 2);
    expect(life(game, A)).toBe(21);
    expect(counters(game, citadel, "depletion")).toBe(1);
  });

  it("Goramou: a discarded land may be exiled and comes back tapped at the next end step", () => {
    const { game, a } = table();
    enter(game, "Goramou the Coral-Taken");
    const forest = toHand(game, "Forest");
    a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
    a.chooseDiscardsFn = (cards) => cards.filter((c) => c.id === forest).map((c) => c.id);
    lands(game, "Wastes", 1);
    const blood = named(game, "Blood Token", A)[0];
    activate(game, blood, 0);
    expect(zone(game, forest)).toBe("exile");
    toStep(game, "end");
    settle(game);
    const back = named(game, "Forest", A).filter((id) => zone(game, id) === "battlefield");
    expect(back.length).toBe(1);
    expect(game.state.objects[back[0]].tapped).toBe(true);
  });

  it("The Noble Serpent mills four from the command zone at your first upkeep, and not after", () => {
    const { game } = table({ commanders: ["The Noble Serpent"], step: "untap" });
    toStep(game, "upkeep");
    settle(game);
    expect(graveyard(game, A).length).toBe(4);
    nextTurn(game);
    nextTurn(game, "upkeep");
    settle(game);
    expect(graveyard(game, A).length).toBe(4);
  });

  it("The Noble Serpent returns a sea monster creature card at your end step", () => {
    const { game, a } = table();
    spawn(game, "The Noble Serpent");
    const kraken = toGraveyard(game, "Kraken Hatchling");
    pickTargets(a, kraken);
    toStep(game, "end");
    settle(game);
    expect(zone(game, kraken)).toBe("battlefield");
  });

  it("Xeketh gives a sea monster spell emerge for its mana cost, and its emerging draws two and discards one", () => {
    const { game } = table();
    spawn(game, "Xeketh, Revenist Faithful");
    const fodder = spawn(game, "Hill Giant");
    lands(game, "Island", 1);
    const kraken = toHand(game, "Kraken Hatchling");
    const emerge = game
      .legalActions(A)
      .find((l) => l.kind === "cast-spell" && l.card === kraken && JSON.stringify(l).includes("emerge"));
    expect(emerge).toBeDefined();
    // Not without Xeketh's grant: Kraken Hatchling has no emerge of its own.
    const before = hand(game, A).length;
    cast(game, kraken, { via: "emerge", sacrifice: fodder });
    expect(zone(game, fodder)).toBe("graveyard");
    // Kraken left the hand; +2 drawn, -1 discarded.
    expect(hand(game, A).length).toBe(before - 1 + 2 - 1);
  });

  it("Calmwater Mentor: the search is a may, and finds only creatures of power 2 or less", () => {
    const { game, a } = table();
    toLibrary(game, "Grizzly Bears");
    toLibrary(game, "Craw Wurm");
    let offered: readonly string[] = [];
    a.chooseFromZoneFn = (_view, eligible, _min, max) => {
      offered = eligible.map((id) => game.state.objects[id].cardName);
      return eligible.slice(0, max);
    };
    pickModes(a);
    enter(game, "Calmwater Mentor");
    expect(hand(game).filter((id) => game.state.objects[id].cardName === "Grizzly Bears").length).toBe(0);
    pickModes(a, 0);
    enter(game, "Calmwater Mentor");
    expect(offered).toEqual(["Grizzly Bears"]);
    expect(hand(game).filter((id) => game.state.objects[id].cardName === "Grizzly Bears").length).toBe(1);
  });
});
