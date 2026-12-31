/**
 * A preload (`node --import`) that runs this checkout's engine from its
 * TypeScript sources, with no build: whatever imports `engine/dist/X.js`, or
 * the package `engine`, gets `engine/src/X.ts` with its types stripped (the
 * sources are `erasableSyntaxOnly`, so blanking the types out is all it takes,
 * and every line keeps its number). `quick.mjs` sets it up; workers and child
 * processes inherit it through NODE_OPTIONS.
 *
 * The 34,000 card files come as one module, bundled once per state of the
 * pool (`vitest-card-bundle.mjs`'s own bundle, ~10 s) and kept in the OS temp
 * dir under the card folders' git tree hashes, so every worktree at the same
 * cards shares it. A card file changed since HEAD is read from its source in
 * place of its part of the bundle, so an edit costs nothing; a card added or
 * deleted makes a bundle of its own.
 *
 * QUICK_TREE is the checkout; QUICK_AT a commit to take the engine's sources
 * from instead of the working tree (tests stay the working tree's: the point is
 * to watch a new test fail on the old engine).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { shardFromBarrel } from "./vitest-card-bundle.mjs";

const TREE = process.env.QUICK_TREE ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const AT = process.env.QUICK_AT ?? "";
const urlOf = (p) => pathToFileURL(p).href;
const SRC = urlOf(path.join(TREE, "engine", "src") + path.sep);
const DIST = urlOf(path.join(TREE, "engine", "dist") + path.sep);
const BARREL = `${SRC}cards/generated.ts`;
const POOL = ["engine/src/cards/pool", "engine/src/cards/tokens"];
const CACHE = path.join(os.tmpdir(), "deckblitz-quick");
fs.mkdirSync(CACHE, { recursive: true });

const sha = (...parts) => parts.reduce((h, p) => h.update(p).update("\0"), createHash("sha1")).digest("hex");
const git = (...args) => execFileSync("git", args, { cwd: TREE, encoding: "utf8", maxBuffer: 1 << 28 });
/** Written whole or not at all: other runs read the same cache. */
const keep = (file, text) => {
  const part = `${file}.${process.pid}`;
  fs.writeFileSync(part, text);
  try {
    fs.renameSync(part, file);
  } catch {
    fs.rmSync(part, { force: true });
  }
  return text;
};
const relOf = (file) => path.relative(TREE, file).split(path.sep).join("/");

/** A file as `commit` has it. */
function fileAt(commit, rel) {
  const kept = path.join(CACHE, `${sha(commit, rel)}.src`);
  return fs.existsSync(kept) ? fs.readFileSync(kept, "utf8") : keep(kept, git("show", `${commit}:${rel}`));
}

function sourceOf(file) {
  const rel = relOf(file);
  return AT === "" || rel.startsWith("engine/src/test/") ? fs.readFileSync(file, "utf8") : fileAt(AT, rel);
}

function stripped(text) {
  // Kept only where stripping takes longer than reading a file does (`game.ts`: half a second).
  if (text.length < 100_000) return stripTypeScriptTypes(text, { mode: "strip" });
  const kept = path.join(CACHE, `${sha(process.version, text)}.js`);
  return fs.existsSync(kept) ? fs.readFileSync(kept, "utf8") : keep(kept, stripTypeScriptTypes(text, { mode: "strip" }));
}

/** What `git diff --name-status` says of the card files: `[status, path]`. */
const cardChanges = (...range) =>
  git("diff", "--name-status", "--no-renames", ...range, "--", ...POOL)
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"));

/** The bundle of the pool as HEAD has it, plus the working tree's added cards
 * and less its deleted ones. */
async function bundle(changes, untracked) {
  const reshaped = [...changes.filter(([s]) => s !== "M"), ...untracked.map((f) => ["A", f])];
  const barrel = path.join(TREE, "engine/src/cards/generated.ts");
  const key = sha(
    "1",
    ...POOL.map((d) => git("rev-parse", `HEAD:${d}`)),
    ...(reshaped.length === 0 ? [] : [fs.readFileSync(barrel, "utf8"), ...reshaped.map(([s, f]) => (s === "D" ? `D ${f}` : `${f} ${fs.readFileSync(path.join(TREE, f), "utf8")}`))]),
  );
  const kept = path.join(CACHE, `cards-${key}.js`);
  if (fs.existsSync(kept)) {
    fs.utimesSync(kept, new Date(), new Date());
    return fs.readFileSync(kept, "utf8");
  }
  console.error("quick: bundling the cards, once for this state of the pool…");
  // Bundled in a process of its own: a gigabyte that a test run then doesn't carry.
  const modified = changes.filter(([s]) => s === "M").map(([, f]) => f);
  execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), "quick-bundle.mjs"), TREE, kept, JSON.stringify(modified)], {
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, NODE_OPTIONS: "" },
  });
  // Bundles nobody has read for two weeks.
  for (const f of fs.readdirSync(CACHE)) {
    const file = path.join(CACHE, f);
    if (f.startsWith("cards-") && Date.now() - fs.statSync(file).mtimeMs > 14 * 86_400_000) fs.rmSync(file, { force: true });
  }
  return fs.readFileSync(kept, "utf8");
}

async function cardModule() {
  const changes = cardChanges("HEAD");
  const untracked = git("ls-files", "--others", "--exclude-standard", "--", ...POOL).split("\n").filter(Boolean);
  let text = await bundle(changes, untracked);
  const own = changes.filter(([s]) => s === "M").map(([, f]) => f);
  const from = AT === "" ? own : [...new Set([...own, ...cardChanges("HEAD", AT).flatMap(([s, f]) => (s === "M" ? [f] : (console.error(`quick: ${f} isn't in both HEAD and ${AT.slice(0, 9)}: the cards are HEAD's there`), [])))])];
  for (const file of from) {
    // The bundle's `CARD_FILES` says which variable holds the file's card: the
    // old one is left under another name, and the source's takes its place.
    const key = file.slice("engine/src/cards/".length).replace(/\.ts$/, "");
    const name = new RegExp(`^\\s*"${key}": (\\S+?),?$`, "m").exec(text)?.[1];
    if (name === undefined || !text.includes(`\nvar ${name} = `)) throw new Error(`quick: can't find ${key} in the card bundle`);
    text = `import ${name} from "./${key}.js";\n${text.replace(`\nvar ${name} = `, `\nvar ${name}$old = `)}`;
  }
  return text;
}

const cards = path.basename(process.argv[1] ?? "") === "quick-bundle.mjs" ? "" : await cardModule();

/** The source behind a built file's URL, or null for anything else: a build
 * kept aside (`.scratch/baseline/<sha>/engine/dist`) is the old engine it was
 * kept for, and was read as this one, new against new (2026-12-30). */
function sourceUrl(url) {
  const bare = url.split("?")[0];
  const rel = bare.startsWith(DIST) ? bare.slice(DIST.length) : bare.includes("/.scratch/") ? undefined : /\/engine\/dist\/(.+)$/.exec(bare)?.[1];
  if (rel !== undefined && rel.endsWith(".js")) return SRC + rel.replace(/\.js$/, ".ts");
  return bare.startsWith(SRC) && bare.endsWith(".js") ? bare.replace(/\.js$/, ".ts") : null;
}

const SHIM = new URL("./quick-vitest.mjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "vitest" && process.env.QUICK_TESTS === "1") return { url: SHIM, shortCircuit: true };
    if (specifier === "engine") return { url: `${SRC}index.ts`, shortCircuit: true };
    // Asked before Node looks for the file: there may be no `dist` at all.
    const at = /^\.{0,2}\//.test(specifier) && context.parentURL !== undefined ? new URL(specifier, context.parentURL.split("?")[0]).href : specifier;
    const early = at.startsWith("file:") ? sourceUrl(at) : null;
    if (early !== null) return { url: early, shortCircuit: true };
    const found = next(specifier, context);
    const late = sourceUrl(found.url);
    return late === null ? found : { url: late, shortCircuit: true };
  },
  load(url, context, next) {
    if (url === BARREL) return { format: "module", source: cards, shortCircuit: true };
    if (url.startsWith(SRC) && url.endsWith(".ts")) {
      const text = sourceOf(fileURLToPath(url));
      return { format: "module", source: stripped(/\/shards\/shard-\d+\.ts$/.test(url) ? (shardFromBarrel(text) ?? text) : text), shortCircuit: true };
    }
    // A test or a probe kept outside the sources.
    if (url.startsWith("file:") && url.endsWith(".ts") && !url.includes("/node_modules/")) return { format: "module", source: stripped(fs.readFileSync(fileURLToPath(url), "utf8")), shortCircuit: true };
    return next(url, context);
  },
});
