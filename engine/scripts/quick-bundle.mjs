// `from-source.mjs`'s card bundle, made in a process of its own:
//   node quick-bundle.mjs <checkout> <output file> <JSON list of the card files changed since HEAD>
// Those are bundled as HEAD has them: the bundle is kept for every checkout at the same cards, and a changed file is read from its source over it.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { bundleCards } from "./vitest-card-bundle.mjs";

const [tree, out, modified] = process.argv.slice(2);
const atHead = new Map(JSON.parse(modified).map((f) => [path.resolve(tree, f), execFileSync("git", ["show", `HEAD:${f}`], { cwd: tree, encoding: "utf8" })]));
const code = await bundleCards(path.join(tree, "engine", "src", "cards"), atHead);
fs.writeFileSync(`${out}.${process.pid}`, code);
try {
  fs.renameSync(`${out}.${process.pid}`, out);
} catch {
  fs.rmSync(`${out}.${process.pid}`, { force: true });
}
