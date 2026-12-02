/**
 * Unfinity's ability stickers (rule 123.7), each sheet's two as the
 * abilities an object with one gains (`STICKER_ABILITIES`): granted here as
 * the engine grants them, a modifier of the sticker's at a fresh timestamp
 * (`stickerAbilityModifier`), and each one played — the trigger fires and
 * does its thing, the activation works, the static applies. A later loss of
 * all abilities takes a sticker's away (rule 613.7).
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { STICKER_ABILITIES, stickerAbilityModifier } from "../cards/sticker-abilities.js";
import { STICKER_SHEETS } from "../stickers.js";
import { hasSubtype } from "../subtypes.js";

import {
  A,
  activate,
  attack,
  B,
  blockOffer,
  cast,
  counters,
  destroy,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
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
  tokensNamed,
  toStep,
  types,
  zone,
} from "./harness.js";

/** Put sheet `sheet`'s ability sticker `index` on `id`. */
function stick(game: Game, id: ObjectId, sheet: number, index: 0 | 1): void {
  const entry = STICKER_ABILITIES[sheet]?.[index];
  if (entry === null || entry === undefined) throw new Error(`sheet ${sheet} sticker ${index} isn't authored`);
  game.state.timestampSeq += 1;
  game.state.objects[id].modifiers.push(stickerAbilityModifier(entry, { sheet: String(sheet), index }, game.state.timestampSeq));
  invalidateComputedCache();
}

/** Grizzly Bears (2/2, no abilities) of `player`'s, with that sticker. */
function stuck(game: Game, sheet: number, index: 0 | 1, player: PlayerId = A, name = "Grizzly Bears"): ObjectId {
  const id = spawn(game, name, player);
  stick(game, id, sheet, index);
  return id;
}

const blockWith = (seat: { declareBlockersFn: unknown }, pairs: readonly (readonly [ObjectId, ObjectId])[]): void => {
  seat.declareBlockersFn = () => pairs.map(([blocker, attacker]) => ({ blocker, attacker }));
};

describe("the sticker table", () => {
  it("has all 48 sheets, two stickers each, every authored ability with its text", () => {
    for (let sheet = 1; sheet <= 48; sheet += 1) {
      const pair = STICKER_ABILITIES[sheet];
      expect(pair, `sheet ${sheet}`).toBeDefined();
      expect(pair).toHaveLength(2);
      for (const [index, entry] of pair.entries()) {
        if (entry === null) continue;
        const abilities = [...(entry.triggered ?? []), ...(entry.activated ?? []), ...(entry.static ?? [])];
        expect(abilities.length + (entry.keywords?.length ?? 0) + (entry.protection !== undefined ? 1 : 0) + (entry.mayPlaySelf !== undefined ? 1 : 0), `${sheet}/${index}`).toBeGreaterThan(0);
        for (const ability of abilities) expect(ability.text, `${sheet}/${index}`).toMatch(/\S/);
        expect(() => stickerAbilityModifier(entry, { sheet: String(sheet), index }, 1)).not.toThrow();
      }
    }
  });

  it("grants the plain keywords", () => {
    const { game } = table();
    const cases: [number, 0 | 1, string[]][] = [
      [1, 0, ["haste"]],
      [2, 0, ["deathtouch"]],
      [3, 0, ["menace"]],
      [4, 1, ["shadow"]],
      [5, 1, ["hexproof"]],
      [6, 0, ["first-strike"]],
      [8, 1, ["infect"]],
      [9, 1, ["double-strike"]],
      [10, 0, ["vigilance"]],
      [11, 0, ["lifelink"]],
      [12, 1, ["vigilance", "reach"]],
      [13, 1, ["indestructible"]],
      [15, 1, ["deathtouch", "lifelink"]],
      [20, 0, ["trample"]],
      [23, 1, ["flying"]],
      [29, 0, ["skulk"]],
    ];
    for (const [sheet, index, kws] of cases) {
      const id = stuck(game, sheet, index);
      for (const kw of kws) expect(keywords(game, id).has(kw), `${sheet}/${index} ${kw}`).toBe(true);
    }
  });

  it("a later loss of all abilities takes a sticker's away (rule 613.7)", () => {
    const { game, a } = table();
    const bears = stuck(game, 23, 1);
    stick(game, bears, 12, 0);
    expect(keywords(game, bears).has("flying")).toBe(true);
    lands(game, "Island", 2);
    cast(game, toHand(game, "Turn to Frog"), { targets: [ref(bears)] });
    expect(keywords(game, bears).has("flying")).toBe(false);
    attack(game, a, [bears]);
    // Its "whenever this creature attacks, you gain 2 life" is gone too.
    expect(life(game, A)).toBe(20);
    // A sticker put on after the loss is granted at a later timestamp: it works.
    stick(game, bears, 23, 1);
    expect(keywords(game, bears).has("flying")).toBe(true);
  });
});

describe("triggered stickers", () => {
  it("2: combat damage to a player makes that many Squirrels", () => {
    const { game, a } = table();
    const bears = stuck(game, 2, 1);
    attack(game, a, [bears]);
    expect(tokensNamed(game, "Squirrel Token", A)).toBe(2);
  });

  it("3: persist returns it with a -1/-1 counter", () => {
    const { game } = table();
    const bears = stuck(game, 3, 1);
    destroy(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(counters(game, bears, "-1/-1")).toBe(1);
  });

  it("4: exalted, exalted — +2/+2 attacking alone", () => {
    const { game, a } = table();
    const bears = stuck(game, 4, 0);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 4 });
  });

  it("6: combat damage to a player draws that many", () => {
    const { game, a } = table();
    const bears = stuck(game, 6, 1);
    const before = hand(game).length;
    attack(game, a, [bears]);
    expect(hand(game).length).toBe(before + 2);
  });

  it("7: attacking proliferates", () => {
    const { game, a } = table();
    const bears = stuck(game, 7, 1);
    game.state.objects[bears].counters["+1/+1"] = 1;
    invalidateComputedCache();
    a.chooseProliferateFn = () => [ref(bears)];
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    expect(counters(game, bears)).toBe(2);
  });

  it("9: bushido 2 when blocked", () => {
    const { game, a, b } = table();
    const bears = stuck(game, 9, 0);
    const wurm = spawn(game, "Craw Wurm", B);
    blockWith(b, [[wurm, bears]]);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    settle(game);
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 4 });
  });

  it("11: must be blocked if able, and +1/+1 for each blocker", () => {
    const { game, a, b } = table();
    const bears = stuck(game, 11, 1);
    spawn(game, "Craw Wurm", B);
    const offer = blockOffer(game, a, [bears]);
    expect(offer.mustBeBlockedIfAble).toContain(bears);

    const t2 = table();
    const bears2 = stuck(t2.game, 11, 1);
    const w1 = spawn(t2.game, "Grizzly Bears", B);
    const w2 = spawn(t2.game, "Grizzly Bears", B);
    blockWith(t2.b, [
      [w1, bears2],
      [w2, bears2],
    ]);
    t2.a.declareAttackersFn = () => [{ attacker: bears2, defender: B }];
    toStep(t2.game, "declare-blockers");
    settle(t2.game);
    expect(pt(t2.game, bears2)).toEqual({ power: 4, toughness: 4 });
    void b;
  });

  it("12: attacking gains 2 life", () => {
    const { game, a } = table();
    const bears = stuck(game, 12, 0);
    attack(game, a, [bears]);
    expect(life(game, A)).toBe(22);
  });

  it("13: attacking bolsters 1", () => {
    const { game, a } = table();
    const bears = stuck(game, 13, 0);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    expect(counters(game, bears)).toBe(1);
  });

  it("14: attacking scries 1", () => {
    const { game, a } = table();
    const bears = stuck(game, 14, 0);
    let scried = 0;
    a.chooseScryFn = (_view, cards) => {
      scried += cards.length;
      return [];
    };
    attack(game, a, [bears]);
    expect(scried).toBe(1);
  });

  it("14: leaving the battlefield may destroy an artifact or enchantment", () => {
    const { game, a } = table();
    const bears = stuck(game, 14, 1);
    const stone = spawn(game, "Mind Stone", B);
    pickTargets(a, stone);
    pickModes(a, 0);
    destroy(game, bears);
    expect(zone(game, stone)).toBe("graveyard");
  });

  it("16: dying may bounce a creature", () => {
    const { game, a } = table();
    const bears = stuck(game, 16, 0);
    const wurm = spawn(game, "Craw Wurm", B);
    pickTargets(a, wurm);
    pickModes(a, 0);
    destroy(game, bears);
    expect(zone(game, wurm)).toBe("hand");
  });

  it("16: attacking pumps creatures you control", () => {
    const { game, a } = table();
    const bears = stuck(game, 16, 1);
    const other = spawn(game, "Grizzly Bears");
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    expect(pt(game, other)).toEqual({ power: 3, toughness: 3 });
  });

  it("17: mentor", () => {
    const { game, a } = table();
    const bears = stuck(game, 17, 0);
    const thopter = spawn(game, "Ornithopter");
    pickTargets(a, thopter);
    a.declareAttackersFn = () => [
      { attacker: bears, defender: B },
      { attacker: thopter, defender: B },
    ];
    toStep(game, "declare-blockers");
    expect(counters(game, thopter)).toBe(1);
  });

  it("17: leaving the battlefield may destroy a creature with power 4 or greater", () => {
    const { game, a } = table();
    const bears = stuck(game, 17, 1);
    const wurm = spawn(game, "Craw Wurm", B);
    pickTargets(a, wurm);
    pickModes(a, 0);
    destroy(game, bears);
    expect(zone(game, wurm)).toBe("graveyard");
  });

  it("18: undying returns it with a +1/+1 counter", () => {
    const { game } = table();
    const bears = stuck(game, 18, 1);
    destroy(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(counters(game, bears)).toBe(1);
  });

  it("19: combat damage flickers a creature you control", () => {
    const { game, a } = table();
    const bears = stuck(game, 19, 0);
    const other = spawn(game, "Grizzly Bears");
    const before = game.state.objects[other].zoneChangeCount ?? 0;
    pickTargets(a, other);
    attack(game, a, [bears]);
    expect(zone(game, other)).toBe("battlefield");
    expect(game.state.objects[other].zoneChangeCount).toBeGreaterThan(before);
  });

  it("22: prowess, prowess", () => {
    const { game } = table();
    const bears = stuck(game, 22, 0);
    lands(game, "Wastes", 2);
    cast(game, toHand(game, "Mind Stone"));
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 4 });
  });

  it("23: afflict 2", () => {
    const { game, a, b } = table();
    const bears = stuck(game, 23, 0);
    const wurm = spawn(game, "Craw Wurm", B);
    blockWith(b, [[wurm, bears]]);
    attack(game, a, [bears]);
    expect(life(game, B)).toBe(18);
  });

  it("24: attacking untaps a permanent", () => {
    const { game, a } = table();
    const bears = stuck(game, 24, 0);
    const land = spawn(game, "Wastes", A, { tapped: true });
    pickTargets(a, land);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    expect(game.state.objects[land].tapped).toBe(false);
  });

  it("24: a creature entering pumps creatures you control", () => {
    const { game } = table();
    const bears = stuck(game, 24, 1);
    enter(game, "Grizzly Bears");
    expect(pt(game, bears)).toEqual({ power: 3, toughness: 3 });
  });

  it("25: leaving the battlefield makes two Foods", () => {
    const { game } = table();
    const bears = stuck(game, 25, 0);
    destroy(game, bears);
    expect(tokensNamed(game, "Food Token", A)).toBe(2);
  });

  it("25: dying destroys a nonland permanent", () => {
    const { game, a } = table();
    const bears = stuck(game, 25, 1);
    const stone = spawn(game, "Mind Stone", B);
    pickTargets(a, stone);
    destroy(game, bears);
    expect(zone(game, stone)).toBe("graveyard");
  });

  it("26: magecraft draws a card", () => {
    const { game } = table();
    stuck(game, 26, 1);
    lands(game, "Mountain", 1);
    const before = hand(game).length;
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    expect(hand(game).length).toBe(before + 1);
  });

  it("28: leaving the battlefield draws a card", () => {
    const { game } = table();
    const bears = stuck(game, 28, 0);
    const before = hand(game).length;
    destroy(game, bears);
    expect(hand(game).length).toBe(before + 1);
  });

  it("28: a creature entering makes it a 13/13 Eldrazi", () => {
    const { game } = table();
    const bears = stuck(game, 28, 1);
    enter(game, "Grizzly Bears");
    expect(pt(game, bears)).toEqual({ power: 13, toughness: 13 });
    expect(subtypes(game, bears)).toContain("Eldrazi");
    expect(subtypes(game, bears)).toContain("Bear");
  });

  it("29: battle cry", () => {
    const { game, a } = table();
    const bears = stuck(game, 29, 1);
    const other = spawn(game, "Grizzly Bears");
    a.declareAttackersFn = () => [
      { attacker: bears, defender: B },
      { attacker: other, defender: B },
    ];
    toStep(game, "declare-blockers");
    expect(pt(game, other)).toEqual({ power: 3, toughness: 2 });
    expect(pt(game, bears)).toEqual({ power: 2, toughness: 2 });
  });

  it("30: attacking gains 3 life and draws a card", () => {
    const { game, a } = table();
    const bears = stuck(game, 30, 1);
    const before = hand(game).length;
    attack(game, a, [bears]);
    expect(life(game, A)).toBe(23);
    expect(hand(game).length).toBe(before + 1);
  });

  it("31: morbid — at each end step, a -1/-1 counter and a card", () => {
    const { game } = table();
    const wurm = stuck(game, 31, 1, A, "Craw Wurm");
    destroy(game, spawn(game, "Grizzly Bears", B));
    const before = hand(game).length;
    toStep(game, "end");
    settle(game);
    expect(counters(game, wurm, "-1/-1")).toBe(1);
    expect(hand(game).length).toBe(before + 1);
  });

  it("31: morbid does nothing if no creature died", () => {
    const { game } = table();
    const wurm = stuck(game, 31, 1, A, "Craw Wurm");
    toStep(game, "end");
    settle(game);
    expect(counters(game, wurm, "-1/-1")).toBe(0);
  });

  it("32: a creature entering deals 2 damage to target player", () => {
    const { game, a } = table();
    stuck(game, 32, 1);
    pickTargets(a, B);
    enter(game, "Grizzly Bears");
    expect(life(game, B)).toBe(18);
  });

  it("33: dying may put X +1/+1 counters on a creature, X its power", () => {
    const { game, a } = table();
    const wurm = stuck(game, 33, 1, A, "Craw Wurm");
    const other = spawn(game, "Grizzly Bears");
    pickTargets(a, other);
    pickModes(a, 0);
    destroy(game, wurm);
    expect(counters(game, other)).toBe(6);
  });

  it("34: attacking makes a Treasure", () => {
    const { game, a } = table();
    const bears = stuck(game, 34, 0);
    attack(game, a, [bears]);
    expect(tokensNamed(game, "Treasure Token", A)).toBe(1);
  });

  it("35: leaving the battlefield makes a player discard", () => {
    const { game, a } = table();
    const bears = stuck(game, 35, 0);
    toHand(game, "Grizzly Bears", B);
    const before = hand(game, B).length;
    pickTargets(a, B);
    destroy(game, bears);
    expect(hand(game, B).length).toBe(before - 1);
  });

  it("35: leaving the battlefield makes five Clown Robots", () => {
    const { game } = table();
    const bears = stuck(game, 35, 1);
    destroy(game, bears);
    expect(tokensNamed(game, "Clown Robot Token", A)).toBe(5);
  });

  it("36: dying returns a noncreature, nonland card", () => {
    const { game, a } = table();
    const bears = stuck(game, 36, 0);
    const stone = toGraveyard(game, "Mind Stone");
    pickTargets(a, stone);
    destroy(game, bears);
    expect(zone(game, stone)).toBe("hand");
  });

  it("36: combat damage mills twice that many", () => {
    const { game, a } = table();
    const bears = stuck(game, 36, 1);
    attack(game, a, [bears]);
    expect(graveyard(game, B).length).toBe(4);
  });

  it("37: ward {2}", () => {
    const { game } = table();
    const bears = stuck(game, 37, 0);
    lands(game, "Mountain", 1, B);
    game.state.priority.holder = B;
    const shock = toHand(game, "Shock", B);
    cast(game, shock, { player: B, targets: [ref(bears)] });
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, shock)).toBe("graveyard");
  });

  it("37: provoke", () => {
    const { game, a } = table();
    const bears = stuck(game, 37, 1);
    const wurm = spawn(game, "Craw Wurm", B, { tapped: true });
    pickTargets(a, wurm);
    pickModes(a, 0);
    const offer = blockOffer(game, a, [bears]);
    expect(game.state.objects[wurm].tapped).toBe(false);
    expect(offer.blockRequirements).toEqual([{ blocker: wurm, attacker: bears }]);
  });

  it("38: +X/+0 for its types, unless it's a Brushwagg", () => {
    const { game, a } = table();
    const bears = stuck(game, 38, 1);
    const wagg = stuck(game, 38, 1, A, "Brushwagg");
    a.declareAttackersFn = () => [
      { attacker: bears, defender: B },
      { attacker: wagg, defender: B },
    ];
    toStep(game, "declare-blockers");
    // Creature, Bear: 2.
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 2 });
    expect(pt(game, wagg).power).toBe(3);
  });

  it("40: attacking puts a +1/+1 counter on it", () => {
    const { game, a } = table();
    const bears = stuck(game, 40, 0);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    expect(counters(game, bears)).toBe(1);
  });

  it("42: heroic", () => {
    const { game } = table();
    const bears = stuck(game, 42, 0);
    lands(game, "Forest", 1);
    cast(game, toHand(game, "Giant Growth"), { targets: [ref(bears)] });
    expect(counters(game, bears)).toBe(2);
  });

  it("46: whenever a creature you control dies, drain 1", () => {
    const { game } = table();
    stuck(game, 46, 1);
    destroy(game, spawn(game, "Grizzly Bears"));
    expect(life(game, B)).toBe(19);
    expect(life(game, A)).toBe(21);
  });

  it("46: it sees itself die", () => {
    const { game } = table();
    const bears = stuck(game, 46, 1);
    destroy(game, bears);
    expect(life(game, B)).toBe(19);
  });

  it("47: attacking gives +5/+5", () => {
    const { game, a } = table();
    const bears = stuck(game, 47, 1);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    expect(pt(game, bears)).toEqual({ power: 7, toughness: 7 });
  });

  it("48: landfall puts a +1/+1 counter on it", () => {
    const { game } = table();
    const bears = stuck(game, 48, 0);
    enter(game, "Forest");
    expect(counters(game, bears)).toBe(1);
  });

  it("48: a creature blocking it gets -4/-4", () => {
    const { game, a, b } = table();
    const bears = stuck(game, 48, 1);
    const wurm = spawn(game, "Craw Wurm", B);
    blockWith(b, [[wurm, bears]]);
    attack(game, a, [bears]);
    // 2/0, it dies before damage: the Bears live.
    expect(zone(game, wurm)).toBe("graveyard");
    expect(zone(game, bears)).toBe("battlefield");
  });
});

describe("activated stickers", () => {
  it("7: sacrifice it to draw two", () => {
    const { game } = table();
    const bears = stuck(game, 7, 0);
    const before = hand(game).length;
    activate(game, bears, 0);
    expect(zone(game, bears)).toBe("graveyard");
    expect(hand(game).length).toBe(before + 2);
  });

  it("8: {C}{C} for noncreature spells only", () => {
    const { game } = table();
    stuck(game, 8, 0);
    expect(() => cast(game, toHand(game, "Bronze Sable"))).toThrow();
    cast(game, toHand(game, "Mind Stone"));
    expect(types(game, game.battlefield.find((id) => game.state.objects[id].cardName === "Mind Stone")!)).toContain("artifact");
  });

  it("10: {1}, {T}: tap target creature", () => {
    const { game } = table();
    const bears = stuck(game, 10, 1);
    lands(game, "Wastes", 1);
    const wurm = spawn(game, "Craw Wurm", B);
    activate(game, bears, 0, { targets: [ref(wurm)] });
    expect(game.state.objects[wurm].tapped).toBe(true);
  });

  it("15: {T}: target creature gains haste", () => {
    const { game } = table();
    const bears = stuck(game, 15, 0);
    const sick = spawn(game, "Grizzly Bears", A, { sick: true });
    activate(game, bears, 0, { targets: [ref(sick)] });
    expect(keywords(game, sick).has("haste")).toBe(true);
  });

  it("19: {T}: untap another target permanent", () => {
    const { game } = table();
    const bears = stuck(game, 19, 1);
    const land = spawn(game, "Wastes", A, { tapped: true });
    activate(game, bears, 0, { targets: [ref(land)] });
    expect(game.state.objects[land].tapped).toBe(false);
  });

  it("20: {3}: monstrosity 3", () => {
    const { game } = table();
    const bears = stuck(game, 20, 1);
    lands(game, "Wastes", 3);
    activate(game, bears, 0);
    expect(counters(game, bears)).toBe(3);
  });

  it("21: outlast {1}", () => {
    const { game } = table();
    const bears = stuck(game, 21, 0);
    lands(game, "Wastes", 1);
    activate(game, bears, 0);
    expect(counters(game, bears)).toBe(1);
    expect(game.state.objects[bears].tapped).toBe(true);
  });

  it("22: {2}, {T}: 2 damage to any target", () => {
    const { game } = table();
    const bears = stuck(game, 22, 1);
    lands(game, "Wastes", 2);
    activate(game, bears, 0, { targets: [ref(B)] });
    expect(life(game, B)).toBe(18);
  });

  it("26: {1}: target creature gains all creature types", () => {
    const { game } = table();
    const bears = stuck(game, 26, 0);
    lands(game, "Wastes", 1);
    activate(game, bears, 0, { targets: [ref(bears)] });
    expect(hasSubtype(subtypes(game, bears), "Elf")).toBe(true);
    expect(hasSubtype(subtypes(game, spawn(game, "Grizzly Bears")), "Elf")).toBe(false);
  });

  it("27: {T}: the target player's next roll gets a die, one ignored by its controller's choice", () => {
    const { game } = table();
    const bears = stuck(game, 27, 0);
    activate(game, bears, 0, { targets: [ref(B)] });
    game.debugApplyEffect(B, { kind: "roll-dice", sides: 6 });
    const awaiting = game.state.awaiting;
    const asked = awaiting?.kind === "choose-modes" && awaiting.ignoreRoll !== undefined;
    const rolled = game.state.eventLog.find((e) => e.type === "dice-rolled");
    // Either A is asked which to ignore (two different dice), or the two
    // dice were the same — then it rolled one result with one ignored.
    if (asked) {
      expect(awaiting.player).toBe(A);
      expect(awaiting.ignoreRoll?.dice).toHaveLength(2);
    } else {
      expect(rolled?.type === "dice-rolled" ? rolled.ignored : undefined).toHaveLength(1);
    }
  });

  it("30: {T}: loot", () => {
    const { game } = table();
    const bears = stuck(game, 30, 0);
    const before = graveyard(game).length;
    activate(game, bears, 0);
    expect(graveyard(game).length).toBe(before + 1);
  });

  it("31: {1}: target creature can't block it", () => {
    const { game, a } = table();
    const bears = stuck(game, 31, 0);
    lands(game, "Wastes", 1);
    const wurm = spawn(game, "Craw Wurm", B);
    activate(game, bears, 0, { targets: [ref(wurm)] });
    const other = spawn(game, "Grizzly Bears");
    const offer = blockOffer(game, a, [bears, other]);
    expect(offer.eligible.find((e) => e.blocker === wurm)?.canBlock).toEqual([other]);
  });

  it("32: {2}: +2/+0", () => {
    const { game } = table();
    const bears = stuck(game, 32, 0);
    lands(game, "Wastes", 2);
    activate(game, bears, 0);
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 2 });
  });

  it("33: {1}: +1/-1", () => {
    const { game } = table();
    const bears = stuck(game, 33, 0);
    lands(game, "Wastes", 1);
    activate(game, bears, 0);
    expect(pt(game, bears)).toEqual({ power: 3, toughness: 1 });
  });

  it("34: {3}: target creature gains flying", () => {
    const { game } = table();
    const bears = stuck(game, 34, 1);
    lands(game, "Wastes", 3);
    activate(game, bears, 0, { targets: [ref(bears)] });
    expect(keywords(game, bears).has("flying")).toBe(true);
  });

  it("38: {T}: one mana of any color", () => {
    const { game } = table();
    stuck(game, 38, 0);
    cast(game, toHand(game, "Llanowar Elves"));
    expect(game.battlefield.some((id) => game.state.objects[id].cardName === "Llanowar Elves")).toBe(true);
  });

  it("39: {T}: gain 1 life", () => {
    const { game } = table();
    const bears = stuck(game, 39, 0);
    activate(game, bears, 0);
    expect(life(game, A)).toBe(21);
  });

  it("41: {5}: creatures you control get +1/+1", () => {
    const { game } = table();
    const bears = stuck(game, 41, 0);
    const other = spawn(game, "Grizzly Bears");
    lands(game, "Wastes", 5);
    activate(game, bears, 0);
    expect(pt(game, bears)).toEqual({ power: 3, toughness: 3 });
    expect(pt(game, other)).toEqual({ power: 3, toughness: 3 });
  });

  it("43: {2}, sacrifice: its power in damage divided among creatures", () => {
    const { game } = table();
    const wurm = stuck(game, 43, 1, A, "Craw Wurm");
    lands(game, "Wastes", 2);
    const x = spawn(game, "Grizzly Bears", B);
    const y = spawn(game, "Craw Wurm", B);
    game.dispatch({
      type: "activate-ability",
      player: A,
      source: wurm,
      abilityIndex: 0,
      targets: [ref(x), ref(y)],
      division: [2, 4],
    });
    settle(game);
    expect(zone(game, wurm)).toBe("graveyard");
    expect(zone(game, x)).toBe("graveyard");
    expect(zone(game, y)).toBe("graveyard");
  });

  it("44: {T}: exile target card from a graveyard", () => {
    const { game } = table();
    const bears = stuck(game, 44, 0);
    const card = toGraveyard(game, "Mind Stone", B);
    activate(game, bears, 0, { targets: [ref(card)] });
    expect(zone(game, card)).toBe("exile");
  });

  it("45: {T}: {2} for creature spells only", () => {
    const { game } = table();
    stuck(game, 45, 0);
    expect(() => cast(game, toHand(game, "Mind Stone"))).toThrow();
    cast(game, toHand(game, "Bronze Sable"));
    expect(game.battlefield.some((id) => game.state.objects[id].cardName === "Bronze Sable")).toBe(true);
  });

  it("46: exile it: cast a nonland card from your graveyard this turn", () => {
    const { game } = table();
    const bears = stuck(game, 46, 0);
    const bolt = toGraveyard(game, "Lightning Bolt");
    lands(game, "Mountain", 1);
    activate(game, bears, 0, { targets: [ref(bolt)] });
    expect(zone(game, bears)).toBe("exile");
    cast(game, bolt, { targets: [ref(B)], via: "graveyard-permission", graveyardGrant: { source: bolt } });
    expect(life(game, B)).toBe(17);
  });

  it("47: {1}: switch its power and toughness", () => {
    const { game } = table();
    const wurm = stuck(game, 47, 0, A, "Craw Wurm");
    lands(game, "Wastes", 1);
    activate(game, wurm, 0);
    expect(pt(game, wurm)).toEqual({ power: 4, toughness: 6 });
  });
});

describe("static stickers", () => {
  it("43: hellbent +3/+3 with an empty hand", () => {
    const { game } = table({ openingHandSize: 0 });
    const bears = stuck(game, 43, 0);
    game.debugApplyEffect(A, { kind: "discard", target: "you", amount: hand(game).length });
    settle(game);
    expect(hand(game)).toHaveLength(0);
    invalidateComputedCache();
    expect(pt(game, bears)).toEqual({ power: 5, toughness: 5 });
    toHand(game, "Mind Stone");
    invalidateComputedCache();
    expect(pt(game, bears)).toEqual({ power: 2, toughness: 2 });
  });

  it("44: threshold — +4/+0 and trample", () => {
    const { game } = table();
    const bears = stuck(game, 44, 1);
    expect(pt(game, bears)).toEqual({ power: 2, toughness: 2 });
    for (let i = 0; i < 7; i += 1) toGraveyard(game, "Wastes");
    invalidateComputedCache();
    expect(pt(game, bears)).toEqual({ power: 6, toughness: 2 });
    expect(keywords(game, bears).has("trample")).toBe(true);
  });

  it("45: at the beginning of combat, a noncreature artifact becomes a 4/4 flyer", () => {
    const { game, a } = table();
    stuck(game, 45, 1);
    const stone = spawn(game, "Mind Stone");
    pickTargets(a, stone);
    toStep(game, "begin-combat");
    settle(game);
    expect(types(game, stone)).toContain("creature");
    expect(pt(game, stone)).toEqual({ power: 4, toughness: 4 });
    expect(keywords(game, stone).has("flying")).toBe(true);
  });
});

describe("protection stickers", () => {
  function opponentCast(game: Game, name: string, land: string, target: ObjectId): void {
    lands(game, land, 1, B);
    game.state.priority.holder = B;
    cast(game, toHand(game, name, B), { player: B, targets: [ref(target)] });
  }

  it("27: protection from odd mana values", () => {
    const { game } = table();
    const bears = stuck(game, 27, 1);
    expect(() => opponentCast(game, "Lightning Bolt", "Mountain", bears)).toThrow();
    const t = table();
    const bears2 = stuck(t.game, 27, 1);
    lands(t.game, "Mountain", 1, B);
    opponentCast(t.game, "Searing Spear", "Mountain", bears2);
    expect(zone(t.game, bears2)).toBe("graveyard");
  });

  it("42: protection from even mana values", () => {
    const { game } = table();
    const bears = stuck(game, 42, 1);
    lands(game, "Mountain", 1, B);
    expect(() => opponentCast(game, "Searing Spear", "Mountain", bears)).toThrow();
    const t = table();
    const bears2 = stuck(t.game, 42, 1);
    opponentCast(t.game, "Lightning Bolt", "Mountain", bears2);
    expect(zone(t.game, bears2)).toBe("graveyard");
  });

  it("40: metalcraft — protection from noncreature permanents with three artifacts", () => {
    const { game } = table();
    const bears = stuck(game, 40, 1);
    const rod = spawn(game, "Rod of Ruin", B);
    const pyro = spawn(game, "Prodigal Pyromancer", B);
    lands(game, "Wastes", 3, B);
    game.state.priority.holder = B;
    // Without metalcraft, the Rod can target it.
    expect(game.canDispatch({ type: "activate-ability", player: B, source: rod, abilityIndex: 0, targets: [ref(bears)] })).toBeNull();
    for (let i = 0; i < 3; i += 1) spawn(game, "Mind Stone");
    invalidateComputedCache();
    expect(game.canDispatch({ type: "activate-ability", player: B, source: rod, abilityIndex: 0, targets: [ref(bears)] })).not.toBeNull();
    // A creature's ability still can.
    expect(game.canDispatch({ type: "activate-ability", player: B, source: pyro, abilityIndex: 0, targets: [ref(bears)] })).toBeNull();
  });
});

describe("the last four stickers", () => {
  it("5: a spell cast pumps it by the generic mana in its cost — {X} at its value, hybrid not generic", () => {
    const { game } = table();
    const bears = stuck(game, 5, 0);
    lands(game, "Wastes", 2);
    cast(game, toHand(game, "Mind Stone"));
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 4 });
    // Blaze, {X}{R} with X = 3: three generic.
    lands(game, "Mountain", 4);
    cast(game, toHand(game, "Blaze"), { x: 3, targets: [{ kind: "player", player: B }] });
    expect(pt(game, bears)).toEqual({ power: 7, toughness: 7 });
    // Kitchen Finks, {1}{G/W}{G/W}: one — a hybrid pip isn't generic (107.4b).
    lands(game, "Forest", 3);
    cast(game, toHand(game, "Kitchen Finks"));
    expect(pt(game, bears)).toEqual({ power: 8, toughness: 8 });
  });

  it("1: a card with it in your graveyard may be cast from there for 2 life more (rules 123.5, 123.7)", () => {
    const { game } = table();
    const bears = stuck(game, 1, 1);
    const name = STICKER_SHEETS.find((s) => s.collector === 1)!.name;
    game.state.objects[bears].stickers = [
      { kind: "ability", sheet: name, index: 1, text: "", position: 0, timestamp: game.state.timestampSeq },
    ];
    const plain = spawn(game, "Grizzly Bears");
    destroy(game, bears);
    destroy(game, plain);
    expect(zone(game, bears)).toBe("graveyard");
    lands(game, "Forest", 4);
    const viaGraveyard = (card: ObjectId) =>
      game.legalActions(A).filter((a) => a.kind === "cast-spell" && a.card === card && a.via === "graveyard-permission");
    expect(viaGraveyard(plain)).toEqual([]);
    expect(viaGraveyard(bears).length).toBeGreaterThan(0);
    cast(game, bears, { via: "graveyard-permission" });
    expect(zone(game, bears)).toBe("battlefield");
    expect(life(game, A)).toBe(18);
  });

  it("39: attacking taps each opponent's creature sharing its power or toughness, signed", () => {
    const { game, a } = table();
    const bears = stuck(game, 39, 1);
    const same = spawn(game, "Grizzly Bears", B);
    const spider = spawn(game, "Giant Spider", B);
    const thopter = spawn(game, "Ornithopter", B);
    const wall = spawn(game, "Wall of Wood", B);
    const mine = spawn(game, "Grizzly Bears", A);
    attack(game, a, [bears]);
    settle(game);
    expect(game.state.objects[same].tapped).toBe(true);
    expect(game.state.objects[spider].tapped).toBe(true);
    expect(game.state.objects[thopter].tapped).toBe(true);
    expect(game.state.objects[wall].tapped).toBe(false);
    expect(game.state.objects[mine].tapped).toBe(false);
  });

  it("39: a power below 0 matches only that power, not 0 (rule 107.1b)", () => {
    const { game, a } = table();
    const bears = stuck(game, 39, 1);
    game.debugApplyEffect(A, { kind: "modify-pt", target: 0, power: -3, toughness: 0, duration: "end-of-turn" }, [ref(bears)]);
    const wall = spawn(game, "Wall of Wood", B);
    attack(game, a, [bears]);
    settle(game);
    expect(game.state.objects[wall].tapped).toBe(false);
  });

  it("41: protection from creatures with two or more creature types", () => {
    const { game } = table();
    const bears = stuck(game, 41, 1);
    const pyro = spawn(game, "Prodigal Pyromancer", B);
    const fanatic = spawn(game, "Mogg Fanatic", B);
    game.state.priority.holder = B;
    expect(game.canDispatch({ type: "activate-ability", player: B, source: pyro, abilityIndex: 0, targets: [ref(bears)] })).not.toBeNull();
    expect(game.canDispatch({ type: "activate-ability", player: B, source: fanatic, abilityIndex: 0, targets: [ref(bears)] })).toBeNull();
  });
});
