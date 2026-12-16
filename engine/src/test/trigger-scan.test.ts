import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { TRIGGER_EVENTS, TRIGGER_KIND_EVENTS, rowEventTypes } from "../trigger-events.js";

// `Game.emit` runs no trigger scan for the two priority events (the bot
// audit's S6: they are most of a quiet turn's events, and the whole-board scan
// for each was 16-25% of a rollout). That holds while nothing can trigger on
// them. The `TriggerSpec` kinds each test the event's type by hand in
// `triggerKindMatches`; the generic `{ on: "event" }` kind reads this table,
// so a row for either event would be an ability that never fires.
describe("the trigger scan skips priority events", () => {
  it("no trigger event is a priority event", () => {
    const types = Object.values(TRIGGER_EVENTS).flatMap((row) => rowEventTypes(row) as readonly string[]);
    expect(types.length).toBeGreaterThan(10);
    expect(types).not.toContain("priority-passed");
    expect(types).not.toContain("priority-received");
  });
});

// `Game.detectTriggers` passes over a permanent none of whose abilities can
// hear an event, by `TRIGGER_KIND_EVENTS`. So the table has to name every
// event an arm of `Game.triggerKindMatches` can answer to: one left out is an
// ability that never fires. Read from the source, each arm's `event.type`
// comparisons against its kind's row.
describe("the trigger scan's table of events", () => {
  const source = readFileSync(fileURLToPath(new URL("../game.ts", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  const from = source.indexOf("  private triggerKindMatches(");
  const body = source.slice(from, source.indexOf("\n  }\n", from));
  /** Each kind's arm, the kinds that share one listed together. */
  const arms: { readonly kinds: readonly string[]; readonly code: string }[] = [];
  let kinds: string[] = [];
  for (const part of body.split(/\n      case "/).slice(1)) {
    const end = part.indexOf('"');
    kinds.push(part.slice(0, end));
    const code = part.slice(end + 2).replace(/\/\/.*$/gm, "");
    if (code.trim() === "") continue;
    arms.push({ kinds, code });
    kinds = [];
  }

  it("finds an arm for every kind of trigger", () => {
    expect(arms.flatMap((arm) => arm.kinds).sort()).toEqual(["event", ...Object.keys(TRIGGER_KIND_EVENTS)].sort());
  });

  it("names every event an arm answers to, and no other", () => {
    for (const { kinds: of, code } of arms) {
      const read = new Set([...code.matchAll(/event\.type (?:===|!==) "([a-z-]+)"/g)].map((m) => m[1]));
      for (const kind of of) {
        if (kind === "event") continue;
        const named: readonly string[] = TRIGGER_KIND_EVENTS[kind as keyof typeof TRIGGER_KIND_EVENTS];
        expect({ kind, events: [...named].sort() }).toEqual({ kind, events: [...read].sort() });
      }
    }
  });
});
