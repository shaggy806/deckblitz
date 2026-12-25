import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

// @ts-expect-error a plain script, without types
import { runEach, runForks } from "../../scripts/process-pool.mjs";

interface Outcome {
  readonly result?: unknown;
  readonly lost?: string;
  readonly err?: string;
}

// What a job makes its process do: die, throw, never end its step, or answer.
const PLAY = `
const play = (job) => {
  if (job === "die") process.exit(7);
  if (job === "throw") throw new Error("a card nobody knows");
  if (job === "hang") for (;;);
  return { job, pid: process.pid };
};
`;
const dir = mkdtempSync(join(tmpdir(), "process-pool-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const forked = join(dir, "forked.mjs");
// It loads slowly, as the engine does: its first job comes before it listens.
writeFileSync(forked, `${PLAY}await new Promise((r) => setTimeout(r, 300));\nprocess.on("message", (job) => process.send(play(job)));\n`);
const single = join(dir, "single.mjs");
writeFileSync(single, `${PLAY}console.log("a line of its own");\nconsole.log("@@ " + JSON.stringify(play(process.argv[2])));\n`);

const JOBS = ["a", "die", "b", "hang", "throw", "c", "d", "e"];
const onEnd = (job: string, outcome: Outcome) => ({ job, ...outcome });
const pools: Record<string, (jobs: readonly string[], atOnce: number) => Promise<(Outcome & { job: string })[]>> = {
  runForks: (jobs, atOnce) => runForks({ url: pathToFileURL(forked).href, heapMb: 100, jobs, atOnce, timeoutMs: 4000, onEnd, label: "test" }),
  runEach: (jobs, atOnce) => runEach({ argv: (job: string) => [single, job], mark: "@@ ", jobs, atOnce, timeoutMs: 4000, onEnd, label: "test" }),
};

describe("a pool of processes", () => {
  for (const [name, run] of Object.entries(pools)) {
    it(`${name}: a process that dies, throws or hangs loses its own job and no other, and the answers keep the jobs' order`, async () => {
      const rows = await run(JOBS, 2);
      expect(rows.map((r) => r.job)).toEqual(JOBS);
      expect(rows.map((r) => r.lost ?? "played")).toEqual(["played", "exit 7", "played", "timeout", "exit 1", "played", "played", "played"]);
      expect(rows.filter((r) => r.result !== undefined).map((r) => (r.result as { job: string }).job)).toEqual(["a", "b", "c", "d", "e"]);
      expect(rows[4]!.err).toContain("a card nobody knows");
    });
  }

  it("runForks plays many jobs in a few processes", async () => {
    const jobs = Array.from({ length: 300 }, (_, i) => `job ${i}`);
    const rows = await pools.runForks!(jobs, 3);
    expect(rows.map((r) => (r.result as { job: string }).job)).toEqual(jobs);
    expect(new Set(rows.map((r) => (r.result as { pid: number }).pid)).size).toBe(3);
  });

  it("no jobs end at once", async () => {
    expect(await pools.runForks!([], 3)).toEqual([]);
  });
});
