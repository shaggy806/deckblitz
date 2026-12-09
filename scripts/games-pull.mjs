#!/usr/bin/env node
// Copies the live site's kept games (`server/src/game-store.ts`) to this
// machine over SSH. They stay on the box unless `--delete` is given (the
// user, 2026-11-27: nothing is removed from the server unasked).
//
//   npm run games:pull                 # copy into games/, leave them on the box
//   npm run games:pull -- --delete     # copy, then delete the copied ones on the box
//   npm run games:pull -- --list       # only say what is there
//
// A game already here whole (the same size, and it gunzips to JSON) isn't
// fetched again. `GAMES_HOST` (deckblitz) and `GAMES_REMOTE_DIR`
// (/opt/mtg-engine/games) say where. With `--delete`, a file is deleted on the
// box only once its copy here has been read back whole. Then
// `npm run game:replay -- <file>`.
//
// Players' problem reports (the Game menu's "Report a problem…") come with
// them into reports/, and each new one is printed with the game it names.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const host = process.env.GAMES_HOST ?? "deckblitz";
const remote = process.env.GAMES_REMOTE_DIR ?? "/opt/mtg-engine/games";
const local = join(root, "games");
const args = process.argv.slice(2);

/** Runs a command on the box, `input` on its stdin; returns its stdout. */
function ssh(command, input = "") {
  const run = spawnSync("ssh", [host, command], { input, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`ssh ${host} failed (${run.status}): ${run.stderr.trim()}`);
  return run.stdout;
}

// A whole minute old (`-mmin +0`), so a file still being written isn't taken half done.
// Players' problem reports first (`server/src/problem-reports.ts`): small
// JSON files, fetched whole each time into reports/, and each new one printed
// with the kept game it names. `REPORTS_REMOTE_DIR` (/opt/mtg-engine/reports).
{
  const reportsRemote = process.env.REPORTS_REMOTE_DIR ?? "/opt/mtg-engine/reports";
  const reportsLocal = join(root, "reports");
  const names = ssh(`cd ${reportsRemote} 2>/dev/null && find . -name '*.json' -printf '%p\\n' || true`)
    .split("\n")
    .map((line) => line.trim().replace(/^\.\//, ""))
    .filter((path) => /^\d{4}-\d{2}-\d{2}\/[0-9A-Za-z-]+\.json$/.test(path));
  const fresh = names.filter((path) => !existsSync(join(reportsLocal, path)));
  console.log(`${host}:${reportsRemote}: ${names.length} report(s), ${fresh.length} new`);
  if (fresh.length > 0 && !args.includes("--list")) {
    mkdirSync(reportsLocal, { recursive: true });
    const tar = spawnSync("tar", ["xf", "-", "-C", reportsLocal], {
      input: spawnSync("ssh", [host, `cd ${reportsRemote} && tar cf - -T -`], { input: `${fresh.join("\n")}\n`, maxBuffer: 64 * 1024 * 1024 }).stdout,
    });
    if (tar.status !== 0) console.log("  the reports didn't arrive");
    for (const path of fresh) {
      let report;
      try {
        report = JSON.parse(readFileSync(join(reportsLocal, path), "utf8"));
      } catch {
        continue;
      }
      // The game it names: `<day>/<room>-<game>-<seed>.json.gz`, on the
      // report's day or the day before (a game begun before midnight).
      const day = path.slice(0, 10);
      const before = new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      const game =
        report.roomId === undefined
          ? null
          : [day, before]
              .flatMap((d) => remoteGames(d).map((name) => `${d}/${name}`))
              .find((p) => p.split("/")[1].startsWith(`${report.roomId}-${report.gameNumber}-`)) ?? null;
      console.log(`\n  reports/${path}${report.turn !== undefined ? `  (turn ${report.turn})` : ""}`);
      console.log(`    game: ${game === null ? (report.roomId === undefined ? "none named" : `${report.roomId} game ${report.gameNumber}, not kept`) : `games/${game}`}`);
      for (const line of String(report.note).split("\n")) console.log(`    ${line}`);
    }
    console.log("");
  }
  if (args.includes("--delete") && names.length > 0) {
    const here = names.filter((path) => existsSync(join(reportsLocal, path)));
    ssh(`cd ${reportsRemote} && xargs -d '\\n' rm -f -- && find . -mindepth 1 -type d -empty -delete`, `${here.join("\n")}\n`);
  }
}

/** The kept games' file names on the box for one day (cached). */
function remoteGames(day) {
  remoteGames.cache ??= new Map();
  if (!remoteGames.cache.has(day)) {
    const out = ssh(`ls ${remote}/${day} 2>/dev/null || true`);
    remoteGames.cache.set(day, out.split("\n").filter((n) => n.endsWith(".json.gz")));
  }
  return remoteGames.cache.get(day);
}

const listing = ssh(`cd ${remote} 2>/dev/null && find . -name '*.json.gz' -mmin +0 -printf '%s %p\\n' || true`);
const files = listing
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line !== "")
  .map((line) => {
    const space = line.indexOf(" ");
    return { bytes: Number(line.slice(0, space)), path: line.slice(space + 1).replace(/^\.\//, "") };
  })
  // Only what the store writes: a day's folder and a plain file name.
  .filter((f) => /^\d{4}-\d{2}-\d{2}\/[A-Za-z0-9-]+\.json\.gz$/.test(f.path));
const total = files.reduce((n, f) => n + f.bytes, 0);
console.log(`${host}:${remote}: ${files.length} game(s), ${(total / 1024).toFixed(0)} KB`);
if (files.length === 0 || args.includes("--list")) {
  for (const f of files) console.log(`  ${f.path}  ${(f.bytes / 1024).toFixed(1)} KB`);
  process.exit(0);
}

/** Whether `f` is here already, whole: the same size, and it gunzips to JSON. */
const whole = (f) => {
  const path = join(local, f.path);
  if (!existsSync(path) || statSync(path).size !== f.bytes) return false;
  try {
    JSON.parse(gunzipSync(readFileSync(path)).toString("utf8"));
    return true;
  } catch {
    return false;
  }
};

mkdirSync(local, { recursive: true });
const had = files.filter(whole);
const wanted = files.filter((f) => !had.includes(f));
if (had.length > 0) console.log(`${had.length} already here`);
// One tar stream for them all: a connection, not one a file.
if (wanted.length > 0) {
  await new Promise((resolve, reject) => {
    const send = spawn("ssh", [host, `cd ${remote} && tar cf - -T -`], { stdio: ["pipe", "pipe", "inherit"] });
    const take = spawn("tar", ["xf", "-", "-C", local], { stdio: ["pipe", "inherit", "inherit"] });
    send.stdout.pipe(take.stdin);
    send.stdin.end(`${wanted.map((f) => f.path).join("\n")}\n`);
    send.on("error", reject);
    take.on("error", reject);
    take.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar exited ${code}`))));
  });
}

const fetched = wanted.filter(whole);
const arrived = [...had, ...fetched];
console.log(`fetched ${fetched.length} of ${wanted.length} new into ${local}`);
if (fetched.length < wanted.length) console.log("  the rest didn't arrive whole");

if (args.includes("--delete") && arrived.length > 0) {
  ssh(`cd ${remote} && xargs -d '\\n' rm -f -- && find . -mindepth 1 -type d -empty -delete`, `${arrived.map((f) => f.path).join("\n")}\n`);
  console.log(`deleted ${arrived.length} on the box`);
} else {
  console.log("left on the box (--delete removes the copied ones there)");
}
console.log(`look at one:  npm run game:replay -- games/${(fetched[0] ?? arrived[0])?.path ?? "<day>/<file>"}`);
