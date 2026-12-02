import { describe, expect, it } from "vitest";
import { A, B, activate, destroy, lands, ref, settle, spawn, table, toStep, zone } from "./harness.js";
import type { ObjectId } from "../primitives.js";

// Bone Shaman: "{B}: Until end of turn, this creature gains 'Creatures dealt
// damage by this creature this turn can't be regenerated this turn.'" A
// `cantBeRegenerated` static granted by `grant-static`, read through
// `cantBeRegeneratedByStatic` as each regeneration would apply (rule
// 701.19c) — before, only printed statics and emblems were read there.

const shield = (game: ReturnType<typeof table>["game"], id: ObjectId): void => {
  game.debugApplyEffect(B, { kind: "regenerate", target: 0 }, [ref(id)]);
  settle(game);
};

describe("Bone Shaman", () => {
  const blocked = (blocker: string) => {
    const t = table();
    lands(t.game, "Swamp", 1);
    const shaman = spawn(t.game, "Bone Shaman");
    const other = spawn(t.game, blocker, B);
    t.a.declareAttackersFn = () => [{ attacker: shaman, defender: B }];
    t.b.declareBlockersFn = () => [{ blocker: other, attacker: shaman }];
    toStep(t.game, "declare-blockers");
    return { ...t, shaman, other };
  };

  it("control: without the activation, a regeneration shield saves the blocker", () => {
    const { game, other } = blocked("Grizzly Bears");
    shield(game, other);
    toStep(game, "end-combat");
    expect(zone(game, other)).toBe("battlefield");
  });

  it("a blocker it dealt lethal damage to can't regenerate", () => {
    const { game, shaman, other } = blocked("Grizzly Bears");
    shield(game, other);
    activate(game, shaman, 0);
    toStep(game, "end-combat");
    expect(zone(game, other)).toBe("graveyard");
    expect(zone(game, shaman)).toBe("battlefield");
  });

  it("a blocker dying beside it can't regenerate either: the destruction is one event", () => {
    const { game, shaman, other } = blocked("Hill Giant");
    shield(game, other);
    activate(game, shaman, 0);
    toStep(game, "end-combat");
    expect(zone(game, shaman)).toBe("graveyard");
    expect(zone(game, other)).toBe("graveyard");
  });

  it("damage dealt before it gained the ability counts (the whole turn)", () => {
    const { game } = table();
    lands(game, "Swamp", 1);
    const shaman = spawn(game, "Bone Shaman");
    const wall = spawn(game, "Wall of Stone", B);
    game.debugApplyEffect(A, { kind: "fight", a: 0, b: 1 }, [ref(shaman), ref(wall)]);
    settle(game);
    activate(game, shaman, 0);
    shield(game, wall);
    destroy(game, wall, A);
    expect(zone(game, wall)).toBe("graveyard");
  });

  it("a creature it didn't damage still regenerates", () => {
    const { game, shaman } = blocked("Grizzly Bears");
    const bystander = spawn(game, "Grizzly Bears", B);
    activate(game, shaman, 0);
    shield(game, bystander);
    destroy(game, bystander, A);
    expect(zone(game, bystander)).toBe("battlefield");
  });

  it("once Bone Shaman has left the battlefield, the creature it damaged regenerates again", () => {
    const { game } = table();
    lands(game, "Swamp", 1);
    const shaman = spawn(game, "Bone Shaman");
    const wall = spawn(game, "Wall of Stone", B);
    game.debugApplyEffect(A, { kind: "fight", a: 0, b: 1 }, [ref(shaman), ref(wall)]);
    settle(game);
    activate(game, shaman, 0);
    destroy(game, shaman, B);
    expect(zone(game, shaman)).toBe("graveyard");
    shield(game, wall);
    destroy(game, wall, A);
    expect(zone(game, wall)).toBe("battlefield");
  });
});
