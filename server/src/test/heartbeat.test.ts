/**
 * The transport's heartbeat (2026-12-11): every connection pinged, a missed
 * pong logged and nothing else done about it yet (`HEARTBEAT_MS`).
 */

import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import type { RoomHost } from "../room-host.js";
import { attachTransport } from "../transport.js";

describe("heartbeat", () => {
  let wss: WebSocketServer | null = null;
  const sockets: WebSocket[] = [];

  afterEach(async () => {
    for (const ws of sockets.splice(0)) ws.terminate();
    await new Promise<void>((resolve) => (wss === null ? resolve() : wss.close(() => resolve())));
    wss = null;
  });

  it("logs a connection that stops answering pings, and leaves it open", async () => {
    const lines: string[] = [];
    const opened: number[] = [];
    const host = {
      open: (link: { id: number }) => void opened.push(link.id),
      message: () => {},
      close: () => {},
      status: () => Promise.reject(new Error("none")),
      importDeck: () => {},
      stop: () => Promise.resolve(),
    } as unknown as RoomHost;
    wss = new WebSocketServer({ port: 0 });
    attachTransport(wss, host, { heartbeatMs: 40, log: (line) => lines.push(line) });
    await new Promise<void>((resolve) => wss!.once("listening", resolve));
    const port = (wss.address() as AddressInfo).port;
    const connect = (autoPong: boolean) =>
      new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}`, { autoPong });
        sockets.push(ws);
        ws.once("open", () => resolve(ws));
        ws.once("error", reject);
      });
    const answering = await connect(true);
    const silent = await connect(false);
    await new Promise((resolve) => setTimeout(resolve, 250));

    // Only the silent one is logged, once however many it misses.
    expect(opened).toEqual([1, 2]);
    expect(lines.filter((l) => l.includes("connection 1 "))).toEqual([]);
    expect(lines.filter((l) => l.startsWith("heartbeat: connection 2 missed a pong"))).toHaveLength(1);
    // And it is left open: the log is all a missed pong does yet.
    expect(silent.readyState).toBe(WebSocket.OPEN);
    expect(answering.readyState).toBe(WebSocket.OPEN);

    // Answering again, it says how many it missed.
    silent.pong();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(lines.some((l) => /^heartbeat: connection 2 answered after \d+ missed$/.test(l))).toBe(true);
  });
});
