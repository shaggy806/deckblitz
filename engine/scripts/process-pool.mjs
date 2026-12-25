// A tool's games in processes of their own, so many at once: what
// `worker-pool.mjs` is for threads. Two ways to have them:
//
//   runForks   a few copies of the script that import the engine once and play
//              job after job, asked and answered by message. In the copy
//              `process.send` is defined: it answers each message with one.
//   runEach    a fresh process a job, whose answer is the line of its output
//              that begins with `mark`, as JSON (without `mark`: all it wrote).
//
// Both take the jobs in order, call `onEnd(job, outcome)` as each ends, and
// resolve to what `onEnd` returned, in the jobs' order. An outcome holds
// `result`, or `lost`: "timeout" for a job past `timeoutMs` (a number, or a
// job's own from a function of it), whose process is killed from outside, so a
// game stuck inside one step can't hold its place for ever, or how its process
// ended. Either costs that job alone: the next gets a fresh process.

import { fork, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { progress, scriptLabel } from "./progress.mjs";

/** How much of what a lost process said on stderr is kept. */
const LAST_WORDS = 600;

async function deal({ jobs, atOnce, timeoutMs, onEnd, label = scriptLabel() }, play, retire = () => {}) {
  const bar = progress(label, jobs.length);
  const answers = [];
  let next = 0;
  const place = async () => {
    const mine = {};
    while (next < jobs.length) {
      const at = next;
      next += 1;
      const job = jobs[at];
      const limit = typeof timeoutMs === "function" ? timeoutMs(job) : timeoutMs;
      const outcome = await play(job, mine, (child) => {
        const late = { is: false };
        late.timer = setTimeout(() => {
          late.is = true;
          child.kill("SIGKILL");
        }, limit);
        return late;
      });
      bar.tick({ failed: outcome.lost !== undefined });
      answers[at] = onEnd(job, outcome);
    }
    retire(mine);
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, place));
  bar.finish();
  return answers;
}

const howItEnded = (late, code, signal) => (late.is ? "timeout" : `exit ${code ?? signal}`);

/** `url` is the script's own (`import.meta.url`); its copies get this run's arguments. */
export function runForks({ url, heapMb, ...pool }) {
  const hire = () => {
    const child = fork(fileURLToPath(url), process.argv.slice(2), { stdio: ["ignore", "ignore", "pipe", "ipc"], execArgv: [`--max-old-space-size=${heapMb}`], windowsHide: true });
    const mine = { child, err: "", end: () => {} };
    child.stderr.on("data", (d) => (mine.err = (mine.err + d).slice(-LAST_WORDS)));
    child.on("message", (result) => mine.end({ result }));
    // `close`, not `exit`: its last words are in by then.
    child.on("close", (code, signal) => {
      mine.gone = true;
      mine.end({ lost: howItEnded(mine.late, code, signal), err: mine.err });
    });
    return mine;
  };
  const play = (job, place, limit) =>
    new Promise((resolve) => {
      if (place.mine === undefined || place.mine.gone) place.mine = hire();
      const { mine } = place;
      mine.late = limit(mine.child);
      mine.end = (outcome) => {
        clearTimeout(mine.late.timer);
        mine.end = () => {};
        resolve(outcome);
      };
      // One that died before it could be asked is reported by its `close`.
      mine.child.send(job, () => {});
    });
  return deal(pool, play, ({ mine }) => mine?.child.kill());
}

/** `argv(job)`: node's arguments, the script's path among them; `input(job)`:
 * what it reads on stdin; `onOutput(job, chunk)`: its output as it comes. An
 * outcome has `out` and `err` (what it wrote), `text` (both as they came) and
 * `seconds` too. */
export function runEach({ argv, input, mark, onOutput, ...pool }) {
  const play = (job, _place, limit) =>
    new Promise((resolve) => {
      const began = Date.now();
      const child = spawn(process.execPath, argv(job), { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      const late = limit(child);
      const said = { out: "", err: "", text: "" };
      for (const [stream, key] of [[child.stdout, "out"], [child.stderr, "err"]]) {
        stream.setEncoding("utf8").on("data", (chunk) => {
          said[key] += chunk;
          said.text += chunk;
          onOutput?.(job, chunk);
        });
      }
      child.stdin.on("error", () => {}); // it died before it read its job
      child.stdin.end(input?.(job));
      child.on("close", (code, signal) => {
        clearTimeout(late.timer);
        const line = mark === undefined ? undefined : said.out.split("\n").find((l) => l.startsWith(mark));
        const result = line !== undefined ? JSON.parse(line.slice(mark.length)) : mark === undefined && code === 0 ? said.out : undefined;
        resolve({ ...said, seconds: Math.round((Date.now() - began) / 1000), ...(result === undefined ? { lost: howItEnded(late, code, signal) } : { result }) });
      });
    });
  return deal(pool, play);
}
