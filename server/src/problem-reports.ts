/**
 * Problem reports from players (`POST /report`): the Game menu's "Report a
 * problem…" (the client's `ui/ReportProblem.tsx`). A report is the player's
 * own words and which game it is about: the room's code and the game's
 * number, which name its kept record (`game-store.ts` writes
 * `<day>/<room>-<game>-<seed>.json.gz`), so `npm run game:replay` plays the
 * game the report is about. The page asks its room worker to send the
 * record so far before it reports, so the record is there to replay.
 *
 * One small JSON file a report, under `reports/` at the repo root
 * (git-ignored; `REPORTS_DIR` moves it, `REPORTS=0` keeps none), in a folder
 * a UTC day. `npm run games:pull` fetches them beside the games and prints
 * each one with the game it names.
 *
 * **Nobody is named**, as a kept game names nobody: no address, only the
 * country Cloudflare says the post came from, and the browser's tag
 * (`PLAYER_TAG`) when the page sends it, which ties a report to that
 * browser's kept games and nothing else. The player's note is kept as they
 * wrote it; the About page says so.
 *
 * **It can't fill the disk**: a body is at most `REPORT_BODY_LIMIT`, a note
 * `REPORT_NOTE_MAX` characters, and an address may send `REPORTS_PER_HOUR`.
 *
 * Main-side: nothing here imports the engine (`test/main-imports.test.ts`).
 */

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";

import { PLAYER_TAG } from "./game-store.js";
import { countryOf, dayOf } from "./usage.js";

/** A report's largest body, raw JSON. */
export const REPORT_BODY_LIMIT = 16 * 1024;
/** A note's most characters. */
export const REPORT_NOTE_MAX = 4000;
/** Reports one address may send an hour. */
export const REPORTS_PER_HOUR = 20;

/** A report as it is kept. */
export interface ProblemReport {
  /** The player's own words. */
  readonly note: string;
  /** The room and which of its games (1, then one more a rematch): the kept
   * record's name. Absent for a report from outside a game. */
  readonly roomId?: string;
  readonly gameNumber?: number;
  /** The turn the game was on, as the page showed it. */
  readonly turn?: number;
  /** The page's own commit (`__PAGE_COMMIT__`). */
  readonly build?: string;
  /** The browser's tag (`PLAYER_TAG`), as its kept games carry it. */
  readonly tag?: string;
  /** The page's size in CSS pixels, and whether it took touch: much of what
   * looks wrong depends on it. */
  readonly screen?: { readonly width: number; readonly height: number; readonly touch: boolean };
}

const int = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** `body` as a report, or `null`: not one this store keeps. Anything else in
 * the body is dropped. */
export function cleanReport(body: unknown): ProblemReport | null {
  if (typeof body !== "object" || body === null) return null;
  const r = body as Record<string, unknown>;
  if (typeof r.note !== "string") return null;
  const note = r.note.trim();
  if (note.length === 0 || note.length > REPORT_NOTE_MAX) return null;
  const out: { -readonly [K in keyof ProblemReport]: ProblemReport[K] } = { note };
  if (r.roomId !== undefined || r.gameNumber !== undefined) {
    if (typeof r.roomId !== "string" || !/^[A-Za-z0-9]{1,16}$/.test(r.roomId)) return null;
    if (!int(r.gameNumber, 0, 1_000_000)) return null;
    out.roomId = r.roomId;
    out.gameNumber = r.gameNumber;
  }
  if (int(r.turn, 0, 100_000)) out.turn = r.turn;
  if (typeof r.build === "string" && /^[0-9a-zA-Z._-]{1,64}$/.test(r.build)) out.build = r.build;
  if (typeof r.tag === "string" && PLAYER_TAG.test(r.tag)) out.tag = r.tag;
  const screen = r.screen as Record<string, unknown> | undefined;
  if (typeof screen === "object" && screen !== null && int(screen.width, 1, 100_000) && int(screen.height, 1, 100_000)) {
    out.screen = { width: screen.width, height: screen.height, touch: screen.touch === true };
  }
  return out;
}

export interface ReportStoreConfig {
  readonly dir: string;
  readonly now?: () => number;
  /** Reports one address may send an hour: `REPORTS_PER_HOUR`. */
  readonly perHour?: number;
}

export class ReportStore {
  readonly dir: string;
  private readonly now: () => number;
  private readonly perHour: number;
  /** Reports this hour, by address. Not kept anywhere else. */
  private sent = new Map<string, number>();
  private sentHour = -1;

  constructor(config: ReportStoreConfig) {
    this.dir = config.dir;
    this.now = config.now ?? Date.now;
    this.perHour = config.perHour ?? REPORTS_PER_HOUR;
  }

  /** Whether `ip` may send another report this hour (and counts it). */
  admits(ip: string): boolean {
    const hour = Math.floor(this.now() / 3_600_000);
    if (hour !== this.sentHour) {
      this.sentHour = hour;
      this.sent = new Map();
    }
    const count = this.sent.get(ip) ?? 0;
    if (count >= this.perHour) return false;
    this.sent.set(ip, count + 1);
    return true;
  }

  /** Keeps `report`; returns the file's path under `dir`, or `null` if it
   * couldn't be written. */
  take(report: ProblemReport, extra: { readonly country?: string } = {}): string | null {
    const at = this.now();
    const day = dayOf(at);
    const time = new Date(at).toISOString().slice(11, 19).replace(/:/g, "");
    const about = report.roomId !== undefined ? `-${report.roomId}-${report.gameNumber}` : "";
    const folder = join(this.dir, day);
    try {
      mkdirSync(folder, { recursive: true });
      // Two in one second from one game: the second gets a number.
      let name = `${time}${about}.json`;
      for (let n = 2; existsSync(join(folder, name)); n += 1) name = `${time}${about}-${n}.json`;
      writeFileSync(join(folder, name), `${JSON.stringify({ ...report, ...extra, at: new Date(at).toISOString() }, null, 2)}\n`);
      return `${day}/${name}`;
    } catch {
      return null;
    }
  }

  /** How many reports are kept. */
  count(): number {
    if (!existsSync(this.dir)) return 0;
    let n = 0;
    for (const day of readdirSync(this.dir, { withFileTypes: true })) {
      if (day.isDirectory()) n += readdirSync(join(this.dir, day.name)).filter((f) => f.endsWith(".json")).length;
    }
    return n;
  }
}

/**
 * `POST /report`: one problem report from a page. A text body, so no
 * preflight. 200 once it's kept, 204 when it isn't (not a report, too many,
 * reports off), so the page can say whether it went. Returns whether the
 * request was this route's.
 */
export function handleReportRoute(
  req: IncomingMessage,
  res: ServerResponse,
  store: ReportStore | null,
  ipOf: (req: IncomingMessage) => string,
  clientOrigin: string,
): boolean {
  if (req.url !== "/report") return false;
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": clientOrigin,
      "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return true;
  }
  if (req.method !== "POST") return false;
  const done = (kept: boolean): void => {
    if (res.headersSent) return;
    res.writeHead(kept ? 200 : 204, { "Access-Control-Allow-Origin": clientOrigin });
    res.end();
  };
  const chunks: Buffer[] = [];
  let size = 0;
  req.on("data", (chunk: Buffer) => {
    size += chunk.length;
    if (size <= REPORT_BODY_LIMIT) chunks.push(chunk);
    else chunks.length = 0;
  });
  req.on("error", () => done(false));
  req.on("end", () => {
    if (store === null || size > REPORT_BODY_LIMIT) return done(false);
    let body: unknown;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return done(false);
    }
    const report = cleanReport(body);
    if (report === null || !store.admits(ipOf(req))) return done(false);
    const country = countryOf(req);
    done(store.take(report, country !== null ? { country } : {}) !== null);
  });
  return true;
}
