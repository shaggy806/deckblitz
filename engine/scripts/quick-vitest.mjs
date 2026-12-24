/**
 * The part of vitest the engine's tests use, for `quick.mjs`: describe, it, the
 * hooks, and vitest's own `expect`. Nothing here times out, mocks or spies: a
 * test that needs one of those runs under vitest alone, and says so here.
 */
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const fromVitest = createRequire(createRequire(import.meta.url).resolve("vitest/package.json"));
const chai = await import(pathToFileURL(fromVitest.resolve("chai")).href);
const matchers = await import(pathToFileURL(fromVitest.resolve("@vitest/expect")).href);
chai.use(matchers.JestExtend);
chai.use(matchers.JestChaiExpect);
chai.use(matchers.JestAsymmetricMatchers);

export const expect = Object.assign((value, message) => chai.expect(value, message), chai.expect);
expect.soft = expect;
expect.fail = (message) => {
  throw new Error(message ?? "expect.fail()");
};

/** Every test of the file being read, in order: `quick.mjs` empties it before each file and runs what is in it after. */
export const tests = [];
const names = [];
let before = [];
let after = [];
const bodyOf = (a, b) => (typeof a === "function" ? a : b);
const rowName = (name, row) => {
  const args = Array.isArray(row) ? row : [row];
  let i = 0;
  return String(name)
    .replace(/%[sdifjoO]/g, (m) => (/[joO]/.test(m) ? JSON.stringify(args[i++]) : String(args[i++])))
    .replace(/\$([\w.]+)/g, (m, key) => {
      const v = key.split(".").reduce((o, k) => o?.[k], args[0]);
      return v === undefined ? m : typeof v === "string" ? v : JSON.stringify(v);
    });
};

export function describe(name, a, b) {
  const [had, hadAfter] = [before, after];
  names.push(typeof name === "function" ? name.name : name);
  before = [...before];
  after = [...after];
  bodyOf(a, b)();
  [before, after] = [had, hadAfter];
  names.pop();
}
export function it(name, a, b) {
  tests.push({ name: [...names, name].join(" > "), body: bodyOf(a, b), before: [...before], after: [...after] });
}
export const test = it;

const nothing = Object.assign(() => {}, { each: () => () => {}, for: () => () => {} });
for (const f of [describe, it]) {
  f.each = (rows) => (name, a, b) => rows.forEach((row) => f(rowName(name, row), () => bodyOf(a, b)(...(Array.isArray(row) ? row : [row]))));
  f.for = (rows) => (name, a, b) => rows.forEach((row) => f(rowName(name, row), () => bodyOf(a, b)(row)));
  f.skip = nothing;
  f.todo = nothing;
  f.skipIf = (no) => (no ? nothing : f);
  f.runIf = (yes) => (yes ? f : nothing);
  f.only = f.concurrent = f.sequential = f;
}
export const beforeEach = (f) => before.push(f);
export const afterEach = (f) => after.push(f);
export const beforeAll = (f) => {
  let done = false;
  before.push(async () => {
    if (done) return;
    done = true;
    await f();
  });
};
export const afterAll = () => {};
export const vi = new Proxy({}, { get: (_t, name) => () => { throw new Error(`quick.mjs has no vi.${String(name)}: run this file with vitest`); } });
