/**
 * What the public port's small `POST` routes share: `/usage` (`usage.ts`),
 * `/games` (`game-store.ts`) and `/report` (`problem-reports.ts`). Each takes
 * a page's text body, which needs no preflight, and answers one that asks for
 * it anyway. (`import-route.ts` isn't one of them: it streams its answer, and
 * says so when a body is too large.)
 *
 * Main-side: nothing here imports the engine (`test/main-imports.test.ts`).
 */

import type { IncomingMessage, ServerResponse } from "node:http";

/** Answers a post: 204 says nothing, 200 with `body` as JSON if it has one.
 * Only the first answer is sent. */
export type PostAnswer = (status: 200 | 204, body?: unknown) => void;

/**
 * Handles a `POST` to `route.path`, or its preflight: `read` is given the
 * body's text once it has all come, or `null` for one longer than
 * `route.limit` bytes, and answers it. A body cut off on its way is answered
 * 204 and never read. Returns whether the request was this route's.
 */
export function handlePost(
  req: IncomingMessage,
  res: ServerResponse,
  route: { readonly path: string; readonly limit: number; readonly clientOrigin: string },
  read: (text: string | null, answer: PostAnswer) => void,
): boolean {
  if (req.url !== route.path) return false;
  const allow = { "Access-Control-Allow-Origin": route.clientOrigin };
  if (req.method === "OPTIONS") {
    res.writeHead(204, { ...allow, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" });
    res.end();
    return true;
  }
  if (req.method !== "POST") return false;
  const answer: PostAnswer = (status, body) => {
    if (res.headersSent) return;
    res.writeHead(status, body === undefined ? allow : { ...allow, "Content-Type": "application/json" });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  const chunks: Buffer[] = [];
  let size = 0;
  req.on("data", (chunk: Buffer) => {
    size += chunk.length;
    if (size <= route.limit) chunks.push(chunk);
    else chunks.length = 0;
  });
  req.on("error", () => answer(204));
  req.on("end", () => read(size > route.limit ? null : Buffer.concat(chunks).toString("utf8"), answer));
  return true;
}

/** `text` read as JSON, or `undefined` where it isn't any. */
export function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** How many posts each address has made this hour. Kept nowhere else. */
export class HourlyCount {
  private hour = -1;
  private byIp = new Map<string, number>();

  /** Whether `ip` may post again at `now`, `most` being an hour's (and counts it). */
  admits(ip: string, most: number, now: number): boolean {
    const hour = Math.floor(now / 3_600_000);
    if (hour !== this.hour) {
      this.hour = hour;
      this.byIp = new Map();
    }
    const count = this.byIp.get(ip) ?? 0;
    if (count >= most) return false;
    this.byIp.set(ip, count + 1);
    return true;
  }
}
