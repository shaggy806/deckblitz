/**
 * What a read of the whole code found on 2026-12-23 about where an ability or
 * a spell came from: what it remembers of its source once that has left, or
 * has come back as a new object (rules 400.7, 608.2h), and small faults near
 * it.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A,
  B,
  cast,
  counters,
  lands,
  life,
  pickFromZone,
  pickModes,
  ref,
  settle,
  spawn,
  table,
  toHand,
  tokensNamed,
  toLibrary,
  zone,
} from "./harness.js";

/** Runs until `source` is on the battlefield with an ability on the stack and
 * alice may respond. */
const withItsAbility = (game: Game, source: ObjectId): void =>
  game.advanceUntil(
    (s) =>
      s.objects[source]?.zone === "battlefield" &&
      s.priority.holder === A &&
      s.zones.shared.stack.some((id) => s.objects[id].kind === "ability"),
  );

/** Alice blinks `id` in response to what is on the stack. */
const blink = (game: Game, id: ObjectId): void => {
  lands(game, "Plains", 1);
  const stint = game.state.objects[id].zoneChangeCount ?? 0;
  cast(game, toHand(game, "Cloudshift"), { targets: [ref(id)], settle: false });
  game.advanceUntil((s) => (s.objects[id].zoneChangeCount ?? 0) > stint && s.objects[id].zone === "battlefield");
};

describe("an ability asks about the permanent it came from, not the one there now (rules 400.7, 608.2h)", () => {
  const responses: Record<string, (game: Game, source: ObjectId) => void> = {
    blinked: blink,
    destroyed: (game, source) => {
      lands(game, "Swamp", 3);
      cast(game, toHand(game, "Murder"), { targets: [ref(source)], settle: false });
      game.advanceUntil((s) => s.objects[source].zone === "graveyard");
    },
  };
  for (const [how, respond] of Object.entries(responses)) {
    it(`how many times its spell was kicked, the permanent ${how} in response (Wolfbriar Elemental)`, () => {
      const { game } = table();
      lands(game, "Forest", 7);
      const elemental = toHand(game, "Wolfbriar Elemental");
      cast(game, elemental, { kicked: true, kickCount: 3, settle: false });
      withItsAbility(game, elemental);
      respond(game, elemental);
      settle(game);
      expect(tokensNamed(game, "Wolf Token", A)).toBe(3);
    });

    it(`how many times its squad cost was paid, the permanent ${how} in response (Galadhrim Brigade)`, () => {
      const { game } = table();
      lands(game, "Forest", 7);
      const brigade = toHand(game, "Galadhrim Brigade");
      cast(game, brigade, { kicked: true, kickCount: 2, settle: false });
      withItsAbility(game, brigade);
      respond(game, brigade);
      settle(game);
      expect(tokensNamed(game, "Galadhrim Brigade", A)).toBe(2);
    });

    it(`which creatures convoked its spell, the permanent ${how} in response (Venerated Loxodon)`, () => {
      const { game } = table();
      const bears = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
      lands(game, "Plains", 3);
      const loxodon = toHand(game, "Venerated Loxodon");
      cast(game, loxodon, { convoke: bears.map((creature) => ({ creature, pays: "generic" as const })), settle: false });
      withItsAbility(game, loxodon);
      respond(game, loxodon);
      settle(game);
      expect(bears.map((id) => counters(game, id))).toEqual([1, 1]);
    });

    it(`how many creatures did, the permanent ${how} in response (Knight-Errant of Eos)`, () => {
      const { game, a } = table();
      const helpers = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
      lands(game, "Plains", 3);
      const knight = toHand(game, "Knight-Errant of Eos");
      cast(game, knight, { convoke: helpers.map((creature) => ({ creature, pays: "generic" as const })), settle: false });
      withItsAbility(game, knight);
      respond(game, knight);
      // The one that came back has looked, for creature cards of mana value 0, and shuffled.
      game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.pendingTriggers.length === 0);
      const [bear, giant] = [toLibrary(game, "Grizzly Bears"), toLibrary(game, "Hill Giant")];
      const seen = pickFromZone(a, bear);
      settle(game);
      expect([seen.offered.includes(bear), seen.offered.includes(giant)]).toEqual([true, false]);
      expect(zone(game, bear)).toBe("hand");
    });

    it(`how many times it had mutated, the permanent ${how} in response (Insatiable Hemophage)`, () => {
      const { game, a } = table();
      const bears = spawn(game, "Grizzly Bears");
      lands(game, "Swamp", 3);
      pickModes(a, 0);
      cast(game, toHand(game, "Insatiable Hemophage"), { overload: true, targets: [ref(bears)], settle: false });
      withItsAbility(game, bears);
      expect(game.state.objects[bears].merged?.timesMutated).toBe(1);
      respond(game, bears);
      settle(game);
      expect([life(game, A), life(game, B)]).toEqual([21, 19]);
    });
  }
});
