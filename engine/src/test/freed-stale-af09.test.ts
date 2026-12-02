/**
 * Freed cards off the `--stale` queue that needed no engine code: the clause
 * most likely to be wrong on each.
 */
import { describe, expect, it } from "vitest";

import {
  A,
  B,
  C,
  activate,
  cast,
  counters,
  hand,
  lands,
  life,
  named,
  pickPermanents,
  pickTargets,
  ref,
  spawn,
  table,
  toHand,
  toStep,
  zone,
} from "./harness.js";

describe("freed cards (stale queue)", () => {
  it("Canker Abomination counts the chosen opponent's creatures, not another's", () => {
    const { game, a } = table({ players: 3 });
    spawn(game, "Grizzly Bears", B);
    for (let i = 0; i < 3; i++) spawn(game, "Grizzly Bears", C);
    spawn(game, "Grizzly Bears", A);
    let offered: readonly string[] = [];
    a.chooseCreatureTypeFn = (_view, _source, options) => {
      offered = options;
      return C;
    };
    lands(game, "Swamp", 4);
    cast(game, toHand(game, "Canker Abomination"));
    expect(offered).toEqual([B, C]);
    const [canker] = named(game, "Canker Abomination");
    expect(game.state.objects[canker].chosenPlayer).toBe(C);
    expect(counters(game, canker, "-1/-1")).toBe(3);
  });

  it("Canker Abomination against the only opponent with no creatures enters with none", () => {
    const { game } = table();
    spawn(game, "Grizzly Bears", A);
    lands(game, "Forest", 4);
    cast(game, toHand(game, "Canker Abomination"));
    const [canker] = named(game, "Canker Abomination");
    expect(counters(game, canker, "-1/-1")).toBe(0);
  });

  it("Cragganwick Cremator deals the discarded creature card's power to the target", () => {
    const { game, a } = table();
    for (const card of [...hand(game, A)]) game.debugMove(card, "library");
    const giant = toHand(game, "Hill Giant");
    lands(game, "Mountain", 4);
    pickTargets(a, B);
    cast(game, toHand(game, "Cragganwick Cremator"));
    expect(zone(game, giant)).toBe("graveyard");
    expect(life(game, B)).toBe(17);
  });

  it("Cragganwick Cremator deals nothing when the card discarded isn't a creature", () => {
    const { game, a } = table();
    for (const card of [...hand(game, A)]) game.debugMove(card, "library");
    const bolt = toHand(game, "Lightning Bolt");
    lands(game, "Mountain", 4);
    pickTargets(a, B);
    cast(game, toHand(game, "Cragganwick Cremator"));
    expect(zone(game, bolt)).toBe("graveyard");
    expect(life(game, B)).toBe(20);
  });

  it("Crown of the Ages moves an Aura from a creature to another creature, any controller's", () => {
    const { game, a } = table();
    const crown = spawn(game, "Crown of the Ages", A);
    const bears = spawn(game, "Grizzly Bears", A);
    const giant = spawn(game, "Hill Giant", B);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Holy Strength"), { targets: [ref(bears)] });
    const [strength] = named(game, "Holy Strength");
    lands(game, "Wastes", 4);
    const seen = pickPermanents(a, giant);
    activate(game, crown, 0, { targets: [ref(strength)] });
    expect(seen.offered).toContain(giant);
    expect(seen.offered).not.toContain(bears);
    expect(game.state.objects[strength].attachedTo).toBe(giant);
  });

  it("Enchantment Alteration moves an Aura on a land only to another land", () => {
    const { game, a } = table();
    const [forest, other] = lands(game, "Forest", 2);
    spawn(game, "Grizzly Bears", A);
    cast(game, toHand(game, "Wild Growth"), { targets: [ref(forest)] });
    const [growth] = named(game, "Wild Growth");
    expect(game.state.objects[growth].attachedTo).toBe(forest);
    lands(game, "Island", 1);
    const seen = pickPermanents(a, other);
    cast(game, toHand(game, "Enchantment Alteration"), { targets: [ref(growth)] });
    expect(seen.offered).not.toContain(forest);
    expect(seen.offered.every((id) => game.state.objects[id].cardName !== "Grizzly Bears")).toBe(true);
    expect(game.state.objects[growth].attachedTo).toBe(other);
  });

  it("Enchantment Alteration moves an Aura on a creature to another creature", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears", A);
    const giant = spawn(game, "Hill Giant", B);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Holy Strength"), { targets: [ref(bears)] });
    const [strength] = named(game, "Holy Strength");
    lands(game, "Island", 1);
    pickPermanents(a, giant);
    cast(game, toHand(game, "Enchantment Alteration"), { targets: [ref(strength)] });
    expect(game.state.objects[strength].attachedTo).toBe(giant);
  });

  it("Dwarven Sea Clan deals 2 to an attacker whose controller has an Island at end of combat", () => {
    const { game, a } = table();
    const clan = spawn(game, "Dwarven Sea Clan", A);
    const bears = spawn(game, "Grizzly Bears", A);
    spawn(game, "Island", A);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    activate(game, clan, 0, { targets: [ref(bears)] });
    expect(zone(game, bears)).toBe("battlefield");
    toStep(game, "postcombat-main");
    expect(zone(game, bears)).toBe("graveyard");
    expect(life(game, B)).toBe(18);
  });

  it("Dwarven Sea Clan can't target an attacker whose controller has no Island", () => {
    const { game, a } = table();
    const clan = spawn(game, "Dwarven Sea Clan", A);
    const bears = spawn(game, "Grizzly Bears", A);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "declare-blockers");
    expect(() => activate(game, clan, 0, { targets: [ref(bears)] })).toThrow(/no legal creature target/);
  });

  it("Dwarven Sea Clan can't be activated in the end of combat step", () => {
    const { game, a } = table();
    const clan = spawn(game, "Dwarven Sea Clan", A);
    const bears = spawn(game, "Grizzly Bears", A);
    spawn(game, "Island", A);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    toStep(game, "end-combat");
    expect(() => activate(game, clan, 0, { targets: [ref(bears)] })).toThrow(/activation condition/);
  });
});
