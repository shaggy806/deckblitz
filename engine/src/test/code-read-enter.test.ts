/**
 * What a read of the whole code found on 2026-12-23 about how things enter,
 * trigger and leave: one rule asked in several places, and one of them
 * forgetting something.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A,
  B,
  activate,
  cast,
  controller,
  hand,
  lands,
  loyalty,
  named,
  nextTurn,
  pickFromZone,
  quiet,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  tokensNamed,
  zone,
} from "./harness.js";

describe("cascade is for less than the spell's mana value as it is on the stack (rule 702.85a)", () => {
  it("an X spell's counts the X chosen (202.3e), countered in response to the cascade or not (Imoti)", () => {
    for (const countered of [false, true]) {
      const { game } = table();
      lands(game, "Wastes", 6);
      spawn(game, "Imoti, Celebrant of Bounty", A);
      // The Titan's mana value isn't less than 6; the Angel's 5 is.
      const angel = toLibrary(game, "Baneslayer Angel");
      const titan = toLibrary(game, "Primeval Titan");
      const one = toHand(game, "Endless One");
      cast(game, one, { x: 6, settle: false });
      if (countered) game.debugApplyEffect(B, { kind: "counter", target: 0 }, [ref(one)]);
      game.advanceUntil((s) => s.awaiting?.kind === "cast-now" || quiet(s));
      expect(game.state.awaiting).toMatchObject({ kind: "cast-now", player: A, cards: [angel] });
      expect(zone(game, titan)).toBe("exile");
      expect(zone(game, one)).toBe(countered ? "graveyard" : "stack");
    }
  });

  it("a prototyped one's is the cost it was cast for (718.3b; Maelstrom Nexus)", () => {
    const { game } = table();
    lands(game, "Swamp", 3);
    spawn(game, "Maelstrom Nexus", A);
    const bears = toLibrary(game, "Grizzly Bears");
    toLibrary(game, "Hill Giant"); // 4 isn't less than {1}{B}{B}'s 3, though it is than {7}'s
    cast(game, toHand(game, "Phyrexian Fleshgorger"), { prototype: true, settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "cast-now" || quiet(s));
    expect(game.state.awaiting).toMatchObject({ kind: "cast-now", cards: [bears] });
  });
});

describe("a permanent that enters under another player's control changed no hands (rule 110.2)", () => {
  /** Bob's Grizzly Bears, which alice has taken. */
  const stolenBears = (game: Game): ObjectId => {
    const bears = spawn(game, "Grizzly Bears", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(bears)]);
    settle(game);
    return bears;
  };
  /** Each way onto the battlefield under a player who doesn't own the card:
   * what alice does with bob's. Returns the permanent. */
  const ways: Record<string, (t: ReturnType<typeof table>) => ObjectId> = {
    "a spell puts it there (Beacon of Unrest)": ({ game }) => {
      lands(game, "Swamp", 5);
      const bears = toGraveyard(game, "Grizzly Bears", B);
      cast(game, toHand(game, "Beacon of Unrest"), { targets: [ref(bears)] });
      return bears;
    },
    "an opponent's pick (Scrounge)": ({ game, b }) => {
      lands(game, "Swamp", 3);
      const ring = toGraveyard(game, "Sol Ring", B);
      pickFromZone(b, ring);
      cast(game, toHand(game, "Scrounge"), { targets: [ref(B)] });
      return ring;
    },
    "every graveyard's (Rise of the Dark Realms)": ({ game }) => {
      lands(game, "Swamp", 9);
      const bears = toGraveyard(game, "Grizzly Bears", B);
      cast(game, toHand(game, "Rise of the Dark Realms"));
      return bears;
    },
    "each opponent's pick (Dredge the Mire)": ({ game, b }) => {
      lands(game, "Swamp", 4);
      const bears = toGraveyard(game, "Grizzly Bears", B);
      pickFromZone(b, bears);
      cast(game, toHand(game, "Dredge the Mire"));
      return bears;
    },
    "a pile (Boneyard Parley)": ({ game, a, b }) => {
      lands(game, "Swamp", 7);
      const bears = toGraveyard(game, "Grizzly Bears", B);
      b.separatePilesFn = () => [[bears], []];
      a.choosePileFn = () => 0;
      cast(game, toHand(game, "Boneyard Parley"), { targets: [ref(bears)] });
      return bears;
    },
    "a land played (Siphon Insight)": ({ game, a }) => {
      lands(game, "Island", 1);
      lands(game, "Swamp", 1);
      const forest = toLibrary(game, "Forest", B);
      pickFromZone(a, forest);
      cast(game, toHand(game, "Siphon Insight"), { targets: [ref(B)] });
      game.dispatch({ type: "play-land", player: A, card: forest });
      settle(game);
      return forest;
    },
    "a spell cast (Siphon Insight)": ({ game, a }) => {
      lands(game, "Island", 1);
      lands(game, "Swamp", 1);
      lands(game, "Wastes", 2);
      const bears = toLibrary(game, "Grizzly Bears", B);
      pickFromZone(a, bears);
      cast(game, toHand(game, "Siphon Insight"), { targets: [ref(B)] });
      cast(game, bears, { via: "impulse" });
      return bears;
    },
    "manifested (Thieving Amalgam)": ({ game }) => {
      spawn(game, "Thieving Amalgam", A);
      const top = game.state.zones.perPlayer[B].library[0];
      nextTurn(game, "draw");
      return top;
    },
    "blinked, once stolen (Cloudshift)": ({ game }) => {
      lands(game, "Plains", 1);
      const bears = stolenBears(game);
      cast(game, toHand(game, "Cloudshift"), { targets: [ref(bears)] });
      return bears;
    },
    "returned from exile, once stolen (Cold Storage)": ({ game }) => {
      lands(game, "Wastes", 3);
      const bears = stolenBears(game);
      const storage = spawn(game, "Cold Storage", A);
      activate(game, storage, 0, { targets: [ref(bears)] });
      activate(game, storage, 1);
      return bears;
    },
    "after a restart (Karn Liberated)": ({ game }) => {
      const karn = spawn(game, "Karn Liberated", A);
      const bears = spawn(game, "Grizzly Bears", B);
      loyalty(game, karn, -3, { targets: [ref(bears)] });
      nextTurn(game);
      nextTurn(game);
      loyalty(game, karn, -14, { atLeast: 14 });
      return named(game, "Grizzly Bears")[0];
    },
  };
  for (const [way, put] of Object.entries(ways)) {
    it(way, () => {
      const t = table();
      const { game } = t;
      spawn(game, "Zidane, Tantalus Thief", B);
      const id = put(t);
      expect(zone(game, id)).toBe("battlefield");
      expect(controller(game, id)).toBe(A);
      // Taken from bob once where it was stolen first, and never as it entered.
      const taken = way.includes("once stolen") ? 1 : 0;
      expect(game.eventsOfType("control-changed").filter((e) => e.object === id).length).toBe(taken);
      expect(tokensNamed(game, "Treasure Token", B)).toBe(taken);
      // And hers it stays, turn after turn.
      nextTurn(game);
      expect(controller(game, id)).toBe(A);
    });
  }

  it("so Khârn the Betrayer, reanimated from bob's graveyard, draws him nothing", () => {
    const { game } = table();
    lands(game, "Swamp", 5);
    const kharn = toGraveyard(game, "Khârn the Betrayer", B);
    const before = hand(game, B).length;
    cast(game, toHand(game, "Beacon of Unrest"), { targets: [ref(kharn)] });
    expect(controller(game, kharn)).toBe(A);
    expect(hand(game, B).length).toBe(before);
  });
});
