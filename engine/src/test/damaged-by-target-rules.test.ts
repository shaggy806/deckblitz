import { describe, expect, it } from "vitest";
import { A, B, activate, destroy, lands, pt, ref, settle, spawn, table, toStep, zone } from "./harness.js";
import type { ObjectId } from "../primitives.js";

// Runesword: "If the creature deals damage to a creature this turn, the
// creature dealt damage can't be regenerated this turn. If a creature dealt
// damage by the targeted creature would die this turn, exile that creature
// instead." Both a rule for the turn bound to the targeted creature's stint
// (`damagedThisTurnBy: { source: { target: 0 } }`): a `timed-static` with
// `cantBeRegenerated` (rule 701.19c) and a `replacement-effect` exiling it
// (rule 614.1a).

const shield = (game: ReturnType<typeof table>["game"], id: ObjectId): void => {
  game.debugApplyEffect(B, { kind: "regenerate", target: 0 }, [ref(id)]);
  settle(game);
};

describe("Runesword", () => {
  const blocked = (blocker: string) => {
    const t = table();
    const sword = spawn(t.game, "Runesword");
    lands(t.game, "Wastes", 3);
    const giant = spawn(t.game, "Hill Giant");
    const other = spawn(t.game, blocker, B);
    t.a.declareAttackersFn = () => [{ attacker: giant, defender: B }];
    t.b.declareBlockersFn = () => [{ blocker: other, attacker: giant }];
    toStep(t.game, "declare-blockers");
    return { ...t, sword, giant, other };
  };

  it("control: without Runesword, a regeneration shield saves the blocker", () => {
    const { game, other } = blocked("Grizzly Bears");
    shield(game, other);
    toStep(game, "end-combat");
    expect(zone(game, other)).toBe("battlefield");
  });

  it("a blocker dealt lethal damage can't regenerate, and is exiled", () => {
    const { game, sword, giant, other } = blocked("Grizzly Bears");
    shield(game, other);
    activate(game, sword, 0, { targets: [ref(giant)] });
    expect(pt(game, giant)).toEqual({ power: 5, toughness: 3 });
    toStep(game, "end-combat");
    expect(zone(game, other)).toBe("exile");
  });

  it("one it only damaged is exiled when it dies later this turn", () => {
    const { game, sword, giant, other } = blocked("Colossus of Sardia");
    activate(game, sword, 0, { targets: [ref(giant)] });
    toStep(game, "postcombat-main");
    expect(zone(game, giant)).toBe("graveyard");
    // The giant left the battlefield this turn: Runesword is sacrificed.
    expect(zone(game, sword)).toBe("graveyard");
    destroy(game, other, A);
    expect(zone(game, other)).toBe("exile");
  });

  it("a creature it didn't damage still regenerates and dies to the graveyard", () => {
    const { game, sword, giant } = blocked("Grizzly Bears");
    const bystander = spawn(game, "Grizzly Bears", B);
    activate(game, sword, 0, { targets: [ref(giant)] });
    shield(game, bystander);
    destroy(game, bystander, A);
    expect(zone(game, bystander)).toBe("battlefield");
    destroy(game, bystander, A);
    expect(zone(game, bystander)).toBe("graveyard");
  });
});
