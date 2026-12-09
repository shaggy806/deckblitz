import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { REPORTS_PER_HOUR, REPORT_NOTE_MAX, ReportStore, cleanReport, handleReportRoute } from "../problem-reports.js";

const tempDir = (): string => mkdtempSync(join(tmpdir(), "reports-"));
const NOON = Date.UTC(2026, 11, 9, 12, 30, 5);

describe("cleanReport", () => {
  it("keeps a note and the game it names, and drops anything else", () => {
    expect(
      cleanReport({
        note: "  The bot attacked with a tapped creature.  ",
        roomId: "LOC12",
        gameNumber: 2,
        turn: 7,
        build: "ff05a2a4f",
        tag: "0123456789",
        screen: { width: 1366, height: 768, touch: false },
        ip: "1.2.3.4",
        hidden: { hand: ["Sol Ring"] },
      }),
    ).toEqual({
      note: "The bot attacked with a tapped creature.",
      roomId: "LOC12",
      gameNumber: 2,
      turn: 7,
      build: "ff05a2a4f",
      tag: "0123456789",
      screen: { width: 1366, height: 768, touch: false },
    });
  });

  it("takes a note alone, from outside a game", () => {
    expect(cleanReport({ note: "The deck builder froze." })).toEqual({ note: "The deck builder froze." });
  });

  it("refuses an empty or overlong note, a bad room, and a room without its game", () => {
    expect(cleanReport({ note: "   " })).toBeNull();
    expect(cleanReport({ note: "x".repeat(REPORT_NOTE_MAX + 1) })).toBeNull();
    expect(cleanReport({ note: "x", roomId: "../../etc", gameNumber: 1 })).toBeNull();
    expect(cleanReport({ note: "x", roomId: "ABCDE" })).toBeNull();
    expect(cleanReport("x")).toBeNull();
  });

  it("drops a field it can't trust rather than the report", () => {
    expect(cleanReport({ note: "x", tag: "not-a-tag", build: "<script>", turn: -1 })).toEqual({ note: "x" });
  });
});

describe("ReportStore", () => {
  it("writes each report under its day, named by its time and game", () => {
    const dir = tempDir();
    const store = new ReportStore({ dir, now: () => NOON });
    expect(store.take({ note: "one", roomId: "LOC12", gameNumber: 1 }, { country: "NZ" })).toBe("2026-12-09/123005-LOC12-1.json");
    // A second in the same second gets a number.
    expect(store.take({ note: "two", roomId: "LOC12", gameNumber: 1 })).toBe("2026-12-09/123005-LOC12-1-2.json");
    expect(store.take({ note: "three" })).toBe("2026-12-09/123005.json");
    expect(store.count()).toBe(3);
    const kept = JSON.parse(readFileSync(join(dir, "2026-12-09", "123005-LOC12-1.json"), "utf8"));
    expect(kept).toEqual({ note: "one", roomId: "LOC12", gameNumber: 1, country: "NZ", at: "2026-12-09T12:30:05.000Z" });
  });

  it("lets one address send so many an hour", () => {
    let now = NOON;
    const store = new ReportStore({ dir: tempDir(), now: () => now });
    for (let i = 0; i < REPORTS_PER_HOUR; i += 1) expect(store.admits("1.2.3.4")).toBe(true);
    expect(store.admits("1.2.3.4")).toBe(false);
    expect(store.admits("5.6.7.8")).toBe(true);
    now += 3_600_000;
    expect(store.admits("1.2.3.4")).toBe(true);
  });
});

describe("POST /report", () => {
  it("answers 200 once a report is kept and 204 when it isn't", async () => {
    const dir = tempDir();
    const store = new ReportStore({ dir, now: () => NOON });
    const server = createServer((req, res) => {
      if (handleReportRoute(req, res, store, () => "1.2.3.4", "https://deckblitz.net")) return;
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const url = `http://localhost:${(server.address() as AddressInfo).port}/report`;
    try {
      const post = (body: string): Promise<Response> => fetch(url, { method: "POST", body });
      const kept = await post(JSON.stringify({ note: "Wrong card exiled", roomId: "LOC12", gameNumber: 1 }));
      expect(kept.status).toBe(200);
      expect(kept.headers.get("access-control-allow-origin")).toBe("https://deckblitz.net");
      expect((await post("not json")).status).toBe(204);
      expect((await post(JSON.stringify({ note: "" }))).status).toBe(204);
      expect((await post(JSON.stringify({ note: "x".repeat(20_000) }))).status).toBe(204);
      expect(readdirSync(join(dir, "2026-12-09"))).toEqual(["123005-LOC12-1.json"]);
    } finally {
      server.close();
    }
  });

  it("answers 204 with reports off", async () => {
    const server = createServer((req, res) => {
      if (handleReportRoute(req, res, null, () => "1.2.3.4", "*")) return;
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    try {
      const answer = await fetch(`http://localhost:${(server.address() as AddressInfo).port}/report`, {
        method: "POST",
        body: JSON.stringify({ note: "x" }),
      });
      expect(answer.status).toBe(204);
    } finally {
      server.close();
    }
  });
});
