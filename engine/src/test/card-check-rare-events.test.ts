/**
 * Lane "rare-events" of the card check: rare slips in what becomes of a spell as it leaves the stack, in which object an ability means, and in
 * how many events something is. One block a fault, each with the number it has in the lane's list.
 */
import { describe, expect, it } from "vitest";
import { A, B, activate, cast, checkStateBased, controller, counters, destroy, lands, life, nextTurn, pickModes, ref, settle, spawn, table, toHand, toLibrary, zone } from "./harness.js";

type Game = ReturnType<typeof table>["game"];

const pass = (game: Game, player = A): void => {
  game.dispatch({ type: "pass-priority", player });
};
/** Lands for anything these tests cast. */
const mana = (game: Game, player = A, n = 4): void => {
  for (const land of ["Mountain", "Plains", "Island", "Swamp"]) lands(game, land, n, player);
};

describe("N228: the cards a spell reveals and exiles are exiled at once (rules 608.2f, 603.2c)", () => {
  it("Demonic Consultation: Laelia sees the first six, then the rest, two events", () => {
    const { game, a } = table();
    lands(game, "Swamp", 1);
    const laelia = spawn(game, "Laelia, the Blade Reforged");
    const giant = toLibrary(game, "Hill Giant");
    for (let i = 0; i < 9; i += 1) toLibrary(game, "Shock");
    a.chooseCardNameFn = () => "Hill Giant";
    cast(game, toHand(game, "Demonic Consultation"));
    expect(zone(game, giant)).toBe("hand");
    expect(counters(game, laelia)).toBe(2);
  });
});

describe("N266: a spell that moves itself as it resolves has left before rebound could apply (Cast Through Time's ruling)", () => {
  it("Teferi's Protection, given rebound by Ojer Pakpatiq, is exiled for good", () => {
    const { game, a } = table();
    mana(game);
    spawn(game, "Ojer Pakpatiq, Deepest Epoch");
    const protection = toHand(game, "Teferi's Protection");
    cast(game, protection);
    expect(zone(game, protection)).toBe("exile");
    let offered = 0;
    a.chooseCastNowFn = () => {
      offered += 1;
      return null;
    };
    nextTurn(game);
    nextTurn(game);
    expect(offered).toBe(0);
  });
});

describe("N267: the owner of a copied spell that shuffles itself into its library shuffles too (rule 701.24c)", () => {
  it("Blue Sun's Zenith and its copy: two shuffles", () => {
    const { game, b } = table();
    lands(game, "Island", 6);
    // "Whenever an opponent shuffles their library, you may put a +1/+1 counter on this creature."
    const trickster = spawn(game, "Cosi's Trickster", B);
    pickModes(b, 0);
    const zenith = toHand(game, "Blue Sun's Zenith");
    cast(game, zenith, { x: 1, targets: [ref(B)], settle: false });
    cast(game, toHand(game, "Twincast"), { targets: [ref(zenith)] });
    expect(zone(game, zenith)).toBe("library");
    expect(counters(game, trickster)).toBe(2);
  });
});

describe("N265: a storm ability counts the spells cast before the spell it is of (rules 702.40a, 400.7)", () => {
  it("Brain Freeze, returned to hand by Remand and cast again: one copy for the first cast, three for the second", () => {
    const { game, a } = table();
    mana(game);
    a.chooseTargetsFn = (_view, _source, specs) => specs.map(() => ref(B));
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    const freeze = toHand(game, "Brain Freeze");
    cast(game, freeze, { targets: [ref(B)], settle: false });
    cast(game, toHand(game, "Remand"), { targets: [ref(freeze)], settle: false });
    pass(game);
    pass(game, B);
    expect(zone(game, freeze)).toBe("hand");
    cast(game, freeze, { targets: [ref(B)] });
    expect(game.eventsOfType("spell-copied")).toHaveLength(3 + 1);
  });
});

describe("N273: a creature that comes back is not the one its Equipment came off (rule 400.7; Grafted Wargear's and Captain's Hook's rulings)", () => {
  /** Alice's `name`, wearing her `equipment`. */
  const wearing = (equipment: string, name = "Grizzly Bears") => {
    const { game } = table();
    const creature = spawn(game, name);
    const worn = spawn(game, equipment);
    lands(game, "Wastes", 2);
    activate(game, worn, 0, { targets: [ref(creature)] });
    expect(game.state.objects[worn].attachedTo).toBe(creature);
    return { game, creature, worn };
  };

  for (const equipment of ["Grafted Wargear", "Captain's Hook"]) {
    it(`${equipment}: a creature blinked by Cloudshift stays`, () => {
      const { game, creature, worn } = wearing(equipment);
      lands(game, "Plains", 1);
      cast(game, toHand(game, "Cloudshift"), { targets: [ref(creature)] });
      expect(game.state.objects[worn].attachedTo).toBeNull();
      expect(zone(game, creature)).toBe("battlefield");
    });
  }

  it("Grafted Wargear: Young Wolf comes back by undying and stays", () => {
    const { game, creature } = wearing("Grafted Wargear", "Young Wolf");
    destroy(game, creature);
    expect(zone(game, creature)).toBe("battlefield");
    expect(counters(game, creature)).toBe(1);
  });

  it("Grafted Wargear moved to another creature: the one it came off is sacrificed, as before", () => {
    const { game, creature, worn } = wearing("Grafted Wargear");
    const elves = spawn(game, "Llanowar Elves");
    activate(game, worn, 0, { targets: [ref(elves)] });
    expect(zone(game, creature)).toBe("graveyard");
    expect(zone(game, elves)).toBe("battlefield");
  });
});

describe("N276: Essence Flux's counter is put there by whoever cast it", () => {
  /** Alice controls bob's Supreme Phantom, a Spirit, and has cast Essence Flux on it with `permanent` out. */
  const flux = (permanent: string) => {
    const { game, a } = table();
    spawn(game, permanent);
    const phantom = spawn(game, "Supreme Phantom", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(phantom)]);
    checkStateBased(game);
    settle(game);
    expect(controller(game, phantom)).toBe(A);
    a.chooseTargetsFn = (_view, _source, specs) => specs.map(() => ref(B));
    lands(game, "Island", 1);
    cast(game, toHand(game, "Essence Flux"), { targets: [ref(phantom)] });
    expect(controller(game, phantom)).toBe(B);
    return { game, phantom };
  };

  it("twice that many with your Vorinclex, Monstrous Raider, though the Spirit came back under its owner's control", () => {
    const { game, phantom } = flux("Vorinclex, Monstrous Raider");
    expect(counters(game, phantom)).toBe(2);
  });

  it("your All Will Be One sees you put it there", () => {
    const { game, phantom } = flux("All Will Be One");
    expect(counters(game, phantom)).toBe(1);
    expect(life(game, B)).toBe(19);
  });
});

describe("N280: a spell with rebound that was bought back goes where its caster chooses (rule 616.1; Cast Through Time's ruling)", () => {
  /** Alice's Capsize, bought back, under Cast Through Time: her answer, what she was offered, and where it went. */
  const capsized = (answer: "hand" | "exile") => {
    const { game, a } = table();
    spawn(game, "Cast Through Time");
    const bears = spawn(game, "Grizzly Bears", B);
    lands(game, "Island", 6);
    const capsize = toHand(game, "Capsize");
    let offered: readonly string[] = [];
    a.chooseReplacementOrderFn = (_view, offer) => {
      offered = offer.options.map((option) => option.name);
      return offer.options.findIndex((option) => option.key === answer);
    };
    let again = 0;
    a.chooseCastNowFn = () => {
      again += 1;
      return null;
    };
    cast(game, capsize, { kicked: true, targets: [ref(bears)] });
    expect(zone(game, bears)).toBe("hand");
    const went = zone(game, capsize);
    nextTurn(game);
    nextTurn(game);
    return { offered, went, again };
  };

  it("back to her hand, and not offered again at her upkeep", () => {
    expect(capsized("hand")).toEqual({ offered: ["Buyback", "Rebound"], went: "hand", again: 0 });
  });

  it("or exiled, and offered again", () => {
    expect(capsized("exile")).toEqual({ offered: ["Buyback", "Rebound"], went: "exile", again: 1 });
  });
});
