/**
 * Runs this checkout's engine tests and scripts straight from the TypeScript
 * sources: no build, no vitest. A test file takes 3-5 seconds and 0.6 GB where
 * vitest takes 4 GB and a build 7-11, so several worktrees' agents need no turn
 * at the machine (`typecheck-turn.mjs`); the whole suite takes 2 minutes in
 * eight processes (2026-12-23: vitest's took 4 at eight workers). Types aren't
 * checked, as vitest doesn't: `npm run typecheck -w engine` still does that.
 * Eight runs go at once on one machine; the next waits for one to end.
 *
 *   npm run quick -w engine -- <test>... [-t "part of a name"] [-v] [--at <commit>]
 *   npm run quick -w engine -- --all [processes]
 *   npm run quick -w engine -- run <script> [its arguments] [--at <commit>]
 *
 * A test is named as vitest takes it (`cmdr-sokka`, part of a path) or by its
 * path, which may lie outside the sources. `run` takes any script that imports
 * `../dist/…` (`scripts/check-scenarios.mjs`, a probe): it gets the sources, in
 * its workers and child processes too. `--at` takes the engine's sources from a
 * commit and leaves the tests and the script as they are here: a new test
 * should fail there, and an old and a new answer can be compared.
 *
 * How it works, and what it keeps in the temp dir: `from-source.mjs`.
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { release, takeQuickTurn } from "../../scripts/machine-slots.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tree = path.resolve(here, "..", "..");
const args = process.argv.slice(2);
const usage = () => {
  console.error(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 27).map((l) => l.replace(/^ \*\/? ?/, "")).join("\n"));
  process.exit(2);
};
/** Take `flag` and its value out of `args`. */
const take = (flag) => {
  const i = args.indexOf(flag);
  return i < 0 ? undefined : args.splice(i, 2)[1];
};
const script = args[0] === "run" ? (args.shift(), args.shift()) : undefined;
if (args.length === 0 && script === undefined) usage();
const at = take("--at");
process.env.QUICK_TREE = tree;
process.env.QUICK_AT = at === undefined ? "" : execFileSync("git", ["rev-parse", "--verify", `${at}^{commit}`], { cwd: tree, encoding: "utf8" }).trim();
const preload = pathToFileURL(path.join(here, "from-source.mjs")).href;
// Behind whatever the person at this machine is doing, a game of theirs above
// all; what it starts takes the same place.
try {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
} catch {
  // Not allowed here: at the usual one.
}
if (!args.includes("--all")) {
  const held = await takeQuickTurn(script !== undefined);
  process.on("exit", () => release(held));
}

if (script !== undefined) {
  const file = [script, path.join(tree, script), path.join(tree, "engine", script)].find((f) => fs.existsSync(f));
  if (file === undefined) usage();
  const child = spawn(process.execPath, [file, ...args], { stdio: "inherit", env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${preload}`.trim() } });
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 137 : 1)));
} else if (args.includes("--all")) {
  await suite(Number(args[args.indexOf("--all") + 1]) || Math.max(1, Math.min(8, os.availableParallelism() - 2)));
} else {
  await run();
}

/** Every test file of the engine, by its path under `src/`. */
function testFiles() {
  const src = path.join(tree, "engine", "src");
  return ["test", "cards"]
    .flatMap((dir) => fs.readdirSync(path.join(src, dir), { recursive: dir === "test" }).map((f) => path.join(src, dir, String(f))))
    .filter((f) => f.endsWith(".test.ts"))
    .sort();
}

async function run() {
  const only = take("-t");
  const shard = take("--shard");
  const loud = args.includes("-v");
  const all = testFiles();
  const named = (name) => {
    if (fs.existsSync(name) && fs.statSync(name).isFile()) return [path.resolve(name)];
    const part = name.replaceAll("\\", "/").replace(/^(.*\/)?engine\/|^src\/|\.ts$/g, "");
    const found = all.filter((f) => f.split(path.sep).join("/").includes(part));
    if (found.length === 0) console.error(`quick: no test file matches ${name}`);
    return found;
  };
  const [part, parts] = (shard ?? "0/1").split("/").map(Number);
  const files = shard !== undefined ? all.filter((_, i) => i % parts === part) : [...new Set(args.filter((a) => a !== "-v").flatMap(named))];
  if (files.length === 0) process.exit(2);
  process.env.QUICK_TESTS = "1";
  await import(preload);
  const { tests, expect } = await import("vitest");
  const began = Date.now();
  let [passed, failed] = [0, 0];
  for (const file of files) {
    const name = path.relative(path.join(tree, "engine", "src"), file).split(path.sep).join("/").replace(/^test\/|\.test\.ts$/g, "");
    const started = Date.now();
    let [ok, bad, left] = [0, 0, 0];
    tests.length = 0;
    try {
      await import(pathToFileURL(file).href);
    } catch (e) {
      console.log(`FAIL ${name}: it doesn't load\n     ${String(e?.stack ?? e).split("\n").slice(0, 8).join("\n     ")}`);
      failed += 1;
      continue;
    }
    for (const t of [...tests]) {
      if (only !== undefined && !t.name.includes(only)) {
        left += 1;
        continue;
      }
      const from = Date.now();
      let skipped = false;
      const skip = () => {
        skipped = true;
        throw new Error("skipped");
      };
      try {
        for (const f of t.before) await f();
        await t.body({ skip, expect, task: { name: t.name } });
        ok += 1;
        if (loud) console.log(`     ok   ${t.name}  ${Date.now() - from} ms`);
      } catch (e) {
        if (skipped) left += 1;
        else {
          bad += 1;
          const frames = String(e?.stack ?? "").split("\n").filter((l) => l.includes("/engine/src/")).slice(0, 4).map((l) => l.trim().replace(/file:\/\/\/.*?\/engine\/src\//, ""));
          console.log(`     FAIL ${t.name}\n       ${String(e?.message ?? e).split("\n").slice(0, 14).join("\n       ").slice(0, 1500)}\n       ${frames.join("\n       ")}`);
        }
      }
      for (const f of t.after) await f();
    }
    passed += ok;
    failed += bad;
    console.log(`${bad > 0 ? "FAIL" : "ok  "} ${name}: ${ok} passed${bad > 0 ? `, ${bad} failed` : ""}${left > 0 ? `, ${left} not run` : ""}  ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
  const engine = process.env.QUICK_AT === "" ? "" : `, on the engine at ${process.env.QUICK_AT.slice(0, 9)}`;
  console.log(`${files.length} files, ${passed} passed, ${failed} failed, ${((Date.now() - began) / 1000).toFixed(1)} s, ${(process.memoryUsage().rss / 2 ** 30).toFixed(1)} GB${engine}`);
  process.exit(failed > 0 ? 1 : 0);
}

/** The whole suite, dealt over `n` processes: the failures, then the counts. */
async function suite(n) {
  const began = Date.now();
  process.env.QUICK_TESTS = "1";
  const one = (i) =>
    new Promise((done) => {
      let out = "";
      const child = spawn(process.execPath, ["--max-old-space-size=6000", fileURLToPath(import.meta.url), "--shard", `${i}/${n}`, ...(at === undefined ? [] : ["--at", at])], { stdio: ["ignore", "pipe", "pipe"] });
      for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (out += d));
      child.on("exit", (code) => done({ i, code, out }));
    });
  // The first makes the card bundle when there is none for these cards; the rest find it.
  await import(preload);
  const runs = await Promise.all(Array.from({ length: n }, (_, i) => one(i)));
  const sum = [0, 0, 0];
  for (const { i, code, out } of runs) {
    const counts = /(\d+) files, (\d+) passed, (\d+) failed/.exec(out);
    if (counts === null) {
      console.log(`part ${i} ended (${code}) before its count:\n${out.slice(-2000)}`);
      sum[2] += 1;
      continue;
    }
    counts.slice(1).forEach((v, k) => (sum[k] += Number(v)));
    const said = out.split("\n").filter((l) => l.trim() !== "" && !/^ok |^\d+ files/.test(l));
    if (said.length > 0) console.log(said.join("\n"));
  }
  console.log(`${sum[0]} files, ${sum[1]} passed, ${sum[2]} failed, ${((Date.now() - began) / 1000).toFixed(0)} s in ${n} processes`);
  process.exit(sum[2] > 0 ? 1 : 0);
}
