// The card census: every card put in a v2 bot's hand on a few fair boards, with
// the mana for it, and whether the bot ever casts it; and every permanent with
// an activated ability put on its battlefield, and whether the ability is ever
// used. What it never uses is a blind spot, whatever deck the card is in: the
// first run (2026-12-16, `docs/plans/bot-card-census.md`) found no extra turn
// ever taken, no impulse draw and no Class levelled.
//
//   npm run bot:census -w engine -- --top 8000 --parallel 12                  # cast, the most played first
//   npm run bot:census -w engine -- --mode abilities --top 6000 --parallel 12
//   npm run bot:census -w engine -- --report FILE [--kind REGEX] [--not REGEX] [--from N] [--count N]
//   npm run bot:census -w engine -- --cards "Time Warp|Jeska's Will" --log    # the moves, with the scores behind them
//
// Four boards, tried in turn until the card is used: level, behind, ahead and
// rich (BOARDS; `--board rich` plays that one alone), three turns of ours on each, the others played by v1. A card it
// never uses isn't always wrong: read the gap to passing beside it (`e:-1.2`,
// a board's first letter; `x` not castable there, `unlisted` never among the
// moves searched) and the card's text. Rows go to `.scratch/bot-census/` as
// they come, and a run begun again goes on from there. It plays `dist/`: build
// first. --dist PATH takes another build, --options JSON the bot's options.
import { fork } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { clockOf } from "./bot-clock.mjs";
import { describeAnswer } from "./describe-answer.mjs";

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(ENGINE, "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const DIST = resolve(flag("dist", join(ENGINE, "dist/index.js")));
const E = await import(pathToFileURL(DIST).href);
const registry = E.createDefaultRegistry();
const SEATS = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
const ME = SEATS[0];
const BASIC = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest", C: "Wastes" };
const OPTIONS = JSON.parse(flag("options", "{}"));
const MODE = flag("mode", "cast");
const LOG = args.includes("--log");

class Stop extends Error {}

/** My library: something for every tutor to find, two cards in five lands. */
const LIBRARY = [
  "Craw Wurm", "Serra Angel", "Shivan Dragon", "Grizzly Bears", "Llanowar Elves", "Hill Giant", "Air Elemental", "Solemn Simulacrum",
  "Lightning Bolt", "Counterspell", "Swords to Plowshares", "Murder", "Divination", "Wrath of God", "Cultivate",
  "Sol Ring", "Bonesplitter", "Swiftfoot Boots", "Phyrexian Arena", "Rancor", "Jace Beleren", "Mind Stone", "Goblin Chieftain", "Zombie Master",
  "Plains", "Island", "Swamp", "Mountain", "Forest", "Command Tower", "Overgrown Tomb", "Sacred Foundry", "Watery Grave", "Isamaru, Hound of Konda",
];

/** The boards a card is tried on, in turn, until it's cast. */
const BOARDS = {
  // Level: everyone has a few creatures and a permanent or two.
  even: {
    life: [33, 31, 29, 27],
    mine: ["Grizzly Bears", "Hill Giant", "Fellwar Stone"],
    theirs: [
      ["Serra Angel", "Hill Giant", "Phyrexian Arena"],
      ["Craw Wurm", "Llanowar Elves", "Bonesplitter"],
      ["Air Elemental", "Grizzly Bears", "Sol Ring"],
    ],
  },
  // Behind: their boards are the bigger ones, our life is lower.
  behind: {
    life: [17, 34, 33, 31],
    mine: ["Grizzly Bears", "Llanowar Elves"],
    hand: ["land", "land"],
    theirs: [
      ["Serra Angel", "Shivan Dragon", "Craw Wurm", "Phyrexian Arena"],
      ["Craw Wurm", "Craw Wurm", "Hill Giant", "Sol Ring"],
      ["Air Elemental", "Air Elemental", "Grizzly Bears", "Bonesplitter"],
    ],
  },
  // Ahead: a wide board of ours, theirs thin, someone nearly out.
  ahead: {
    life: [36, 24, 14, 9],
    mine: ["Serra Angel", "Craw Wurm", "Hill Giant", "Grizzly Bears", "Grizzly Bears", "Llanowar Elves"],
    hand: ["Ulamog's Crusher"],
    theirs: [["Hill Giant", "Sol Ring"], ["Grizzly Bears", "Wall of Wood"], ["Llanowar Elves"]],
  },
  // Rich: something for nearly every card to work on, which the other three
  // lack, so a card left in hand here is one the bot won't play rather than
  // one with nothing to do. Our commander out; tokens, counters, an Equipment,
  // an Aura and four tribes; a graveyard of every type; a hand of cards too
  // dear for the turn (what a ritual is for) and lands to spare; their boards
  // with nonbasic lands, artifacts, enchantments and gold cards.
  rich: {
    life: [24, 27, 22, 18],
    mine: [
      "Miirym, Sentinel Wyrm", "Goblin Chieftain", "Zombie Master", "Champion of the Parish", "Solemn Simulacrum", "Thran Dynamo", "Bonesplitter", "Propaganda",
      "Snow-Covered Forest", "Reliquary Tower",
    ],
    tokens: ["Treasure Token", "Treasure Token", "Human Citizen Token", "Human Citizen Token"],
    counters: { "Champion of the Parish": 2 },
    commander: "Miirym, Sentinel Wyrm",
    hand: ["land", "land", "land", "Wurmcoil Engine", "Ulamog's Crusher", "Meteor Golem"],
    coloredHand: { W: "Sun Titan", U: "Mulldrifter", B: "Grave Titan", R: "Inferno Titan", G: "Avenger of Zendikar" },
    graveyard: [
      "Wurmcoil Engine", "Grave Titan", "Gravecrawler", "Diregraf Captain", "Shivan Dragon", "Mind Stone", "Sol Ring", "Phyrexian Arena", "Rancor", "Cultivate", "Lightning Bolt",
      "Divination", "Evolving Wilds", "Command Tower", "Forest",
    ],
    theirs: [
      ["Baleful Strix", "Serra Angel", "Phyrexian Arena", "Command Tower", "Breeding Pool"],
      ["Craw Wurm", "Sol Ring", "Arcane Signet", "Rhystic Study", "Overgrown Tomb", "Command Tower"],
      ["Niv-Mizzet, Parun", "Bonesplitter", "Grizzly Bears", "Steam Vents", "Command Tower"],
    ],
  },
};
/** The boards played: all of them, or `--board rich,even`. */
const PLAYED = flag("board", null)?.split(",") ?? Object.keys(BOARDS);

const pipsOf = (cost) => {
  const pips = {};
  for (const [, inner] of (cost ?? "").matchAll(/\{([^}]+)\}/g)) {
    for (const c of "WUBRGC") if (inner === c) pips[c] = (pips[c] ?? 0) + 1;
    if (inner.includes("/")) {
      const first = inner.split("/").find((x) => "WUBRG".includes(x));
      if (first !== undefined) pips[first] = (pips[first] ?? 0) + 1;
    }
  }
  return pips;
};

function landsFor(def) {
  const cost = def.manaCost ?? "";
  const pips = pipsOf(cost);
  for (const c of def.colorIdentity ?? []) pips[c] ??= 1;
  for (const c of E.colorIdentityOf?.(def) ?? []) pips[c] ??= 1;
  const colors = Object.keys(pips);
  if (colors.length === 0) colors.push("W"), (pips.W = 1);
  const mv = E.manaValue(E.parseManaCost(cost));
  const total = Math.min(14, Math.max(7, mv + 3 + (cost.includes("{X}") ? 3 : 0)));
  const lands = [];
  for (const c of colors) for (let i = 0; i < pips[c]; i += 1) lands.push(BASIC[c]);
  for (let i = 0; lands.length < total; i += 1) lands.push(BASIC[colors[i % colors.length]]);
  return { lands, basics: colors.map((c) => BASIC[c]) };
}

function seatOf(player) {
  const holder = { current: new E.AutomaticController(player) };
  const proxy = new Proxy(
    {},
    {
      get: (_, key) => {
        const value = holder.current[key];
        return typeof value === "function" ? value.bind(holder.current) : value;
      },
      has: (_, key) => key in holder.current,
    },
  );
  return { proxy, arm: (controller) => (holder.current = controller) };
}

/** The card on one board, three of my turns; what I did with it. */
function play(name, boardName, mode) {
  const board = BOARDS[boardName];
  const def = registry.get(name);
  const { lands, basics } = landsFor(def);
  const seats = Object.fromEntries(SEATS.map((p) => [p, seatOf(p)]));
  const mine = [];
  for (let i = 0; i < 99; i += 1) mine.push(i % 5 < 2 ? basics[i % basics.length] : LIBRARY[i % LIBRARY.length]);
  const game = E.Game.create({
    seed: 11,
    registry,
    rules: E.COMMANDER_RULES,
    controllers: Object.fromEntries(SEATS.map((p) => [p, seats[p].proxy])),
    decks: SEATS.map((player, i) => ({
      player,
      ...(player === ME && board.commander !== undefined ? { commanders: [board.commander] } : {}),
      cards: player === ME ? mine : Array.from({ length: 60 }, (_, k) => (k % 2 === 0 ? ["", "Forest", "Swamp", "Mountain"][i] : ["", "Centaur Courser", "Gravedigger", "Hill Giant"][i])),
    })),
  });
  game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === ME && s.priority.holder === ME && s.turn.step === "precombat-main");
  const state = game.state;
  for (const player of SEATS) {
    state.zones.perPlayer[player].hand = [];
    state.players[player].landsPlayedThisTurn = 0;
  }
  state.zones.shared.battlefield = [];
  state.turn.number += 7 * 4;
  const put = (card, player, zone, options = {}) => game.debugSpawn(card, player, zone, options);
  for (const land of lands) put(land, ME, "battlefield", { summoningSick: false });
  for (const card of board.mine) {
    const id = put(card, ME, "battlefield", { summoningSick: false });
    if (board.counters?.[card] !== undefined) state.objects[id].counters = { ...state.objects[id].counters, "+1/+1": board.counters[card] };
    if (card === board.commander) {
      state.objects[id].isCommander = true;
      state.zones.perPlayer[ME].command = [];
    }
  }
  for (const card of board.tokens ?? []) state.objects[put(card, ME, "battlefield", { summoningSick: false })].isToken = true;
  for (const card of board.graveyard ?? []) put(card, ME, "graveyard");
  // One dear card of the tested card's colour, for a ritual or a discard.
  const dear = Object.entries(board.coloredHand ?? {}).find(([c]) => (def.manaCost ?? "").includes(c) || (def.colorIdentity ?? []).includes(c));
  if (dear !== undefined && dear[1] !== name) put(dear[1], ME, "hand");
  for (const card of ["Serra Angel", "Divination", basics[0], "Grizzly Bears"]) put(card, ME, "graveyard");
  SEATS.slice(1).forEach((player, i) => {
    const land = ["Forest", "Swamp", "Mountain"][i];
    for (let k = 0; k < 6; k += 1) put(land, player, "battlefield", { summoningSick: false });
    for (const card of board.theirs[i]) put(card, player, "battlefield", { summoningSick: false });
    for (const card of [["Shivan Dragon", "Cultivate"], ["Gravedigger", "Murder"], ["Hill Giant", "Lightning Bolt"]][i]) put(card, player, "graveyard");
    for (const card of [["Craw Wurm", "Cultivate", "Giant Growth"], ["Gravedigger", "Murder", "Sengir Vampire"], ["Shivan Dragon", "Lightning Bolt", "Divination"]][i]) put(card, player, "hand");
  });
  for (const card of board.hand ?? []) put(card === "land" ? basics[0] : card, ME, "hand");
  SEATS.forEach((player, i) => (state.players[player].life = board.life[i]));
  put(name, ME, mode === "cast" ? "hand" : "battlefield", mode === "cast" ? {} : { summoningSick: false });

  // What enters tapped (Treetop Village, Temple of the False God's kin) has had its turn.
  for (const id of state.zones.shared.battlefield) state.objects[id].tapped = false;

  const turns = 3;
  let own = 0;
  let lastOwnTurn = -1;
  const faces = new Set([name, ...(def.faces ?? []).map((f) => f.name ?? f)]);
  const isCard = (s, id) => s.objects[id]?.cardName === name || faces.has(s.objects[id]?.cardName);
  const result = { castable: false, cast: null, castOwn: null, listed: false, margin: null, abilities: {}, choices: {}, moves: [] };
  let traced = [];
  const value = (after, scoredAs) =>
    after === null ? null : scoredAs !== undefined ? E.scoreOutcome?.(scoredAs, E.DEFAULT_WEIGHTS) ?? null : E.evaluateState(after, registry, ME, E.DEFAULT_WEIGHTS);
  const options = { ...OPTIONS, ...clockOf(E, "work") };
  if (options.weights !== undefined) options.weights = { ...E.DEFAULT_WEIGHTS, ...options.weights };
  const bot = new E.EvalBotController(ME, registry, { ...options, trace: (action, after, scoredAs) => traced.push([action, after, scoredAs]) });
  const act = bot.act.bind(bot);
  bot.act = (view) => {
    const s = view.state;
    const active = s.turnOrder[s.turn.activePlayerIndex];
    if (active === ME && s.turn.number !== lastOwnTurn) {
      lastOwnTurn = s.turn.number;
      own += 1;
      if (own > turns) throw new Stop();
    }
    if (mode === "cast" && result.cast !== null && s.turn.number > result.cast) throw new Stop();
    traced = [];
    const action = act(view);
    const ownMain = active === ME && s.awaiting === null && s.zones.shared.stack.length === 0 && (s.turn.step === "precombat-main" || s.turn.step === "postcombat-main");
    if (s.awaiting === null) {
      const passed = traced.find(([a]) => a.type === "pass-priority");
      const passValue = passed === undefined ? null : value(passed[1], passed[2]);
      for (const l of view.legalActions()) {
        if (l.kind === "cast-spell" && isCard(s, l.card)) result.castable = true;
        if (l.kind === "activate-ability" && isCard(s, l.source) && !bot.isManaOnlyAbility(l)) {
          const a = (result.abilities[l.abilityIndex] ??= { offered: 0, used: 0, margin: null, listed: false });
          a.offered += 1;
        }
      }
      if (passValue !== null) {
        for (const [a, after, scoredAs] of traced) {
          if (a.type === "cast-spell" && isCard(s, a.card)) {
            result.listed = true;
            const v = value(after, scoredAs);
            if (v !== null && (ownMain || result.margin === null)) result.margin = Math.max(result.margin ?? -Infinity, v - passValue);
          }
          if (a.type === "activate-ability" && isCard(s, a.source)) {
            const r = (result.abilities[a.abilityIndex] ??= { offered: 0, used: 0, margin: null, listed: false });
            r.listed = true;
            const v = value(after, scoredAs);
            if (v !== null) r.margin = Math.max(r.margin ?? -Infinity, v - passValue);
          }
        }
      }
    } else if (s.awaiting.kind === "choose-modes" && s.awaiting.player === ME && s.awaiting.minModes === 0) {
      const src = s.objects[s.awaiting.source];
      const host = src?.sourceObjectId != null ? (s.objects[src.sourceObjectId] ?? src) : src;
      if (host !== undefined && faces.has(host.cardName)) {
        const c = (result.choices[s.awaiting.modes.map((m) => m.effect.kind).join()] ??= { asked: 0, taken: 0 });
        c.asked += 1;
        if (action.type === "choose-modes" && action.modes.length > 0) c.taken += 1;
      }
    }
    if (action.type === "cast-spell" && isCard(s, action.card)) {
      result.cast ??= s.turn.number;
      result.castOwn ??= active === ME ? own : own + 0.5;
    }
    if (action.type === "activate-ability" && isCard(s, action.source)) {
      const a = (result.abilities[action.abilityIndex] ??= { offered: 0, used: 0, margin: null, listed: false });
      a.used += 1;
    }
    if (LOG && (action.type !== "pass-priority" || traced.length > 1)) {
      result.moves.push(`${active === ME ? `my turn ${own}` : `${active}'s turn`} ${s.turn.step}: ${describeAnswer(E, s, action, registry)} [${bot.lastDecision?.via}]`);
      const scores = traced.map(([a, after, scoredAs]) => [value(after, scoredAs), describeAnswer(E, s, a, registry)]).sort((a, b) => (b[0] ?? -1e9) - (a[0] ?? -1e9));
      for (const [v, text] of scores.slice(0, 7)) result.moves.push(`        ${v === null ? "refused" : v.toFixed(2)}  ${text.slice(0, 120)}`);
    }
    return action;
  };
  seats[ME].arm(bot);
  for (const player of SEATS.slice(1)) seats[player].arm(new E.HeuristicBotController(player, registry));
  let error = null;
  const started = performance.now();
  try {
    game.advanceUntil(() => performance.now() - started > 60_000);
  } catch (e) {
    if (!(e instanceof Stop)) error = String(e?.stack ?? e).split("\n").slice(0, 3).join(" | ");
  }
  result.seconds = +((performance.now() - started) / 1000).toFixed(2);
  if (error !== null) result.error = error;
  if (!LOG) delete result.moves;
  return result;
}

function census(name, mode) {
  const def = registry.get(name);
  const row = { name, mode, mv: E.manaValue(E.parseManaCost(def.manaCost ?? "")), types: def.types, boards: {} };
  for (const board of PLAYED) {
    const r = play(name, board, mode);
    row.boards[board] = r;
    if (LOG) {
      console.log(`\n== ${name} (${mode}) on "${board}": castable ${r.castable}, cast ${r.castOwn}, margin ${r.margin?.toFixed(2)}, abilities ${JSON.stringify(r.abilities)} choices ${JSON.stringify(r.choices)} ${r.error ?? ""}`);
      for (const m of r.moves) console.log(`   ${m}`);
    }
    if (mode === "cast" && r.cast !== null) break;
    if (mode === "abilities" && Object.values(r.abilities).length > 0 && Object.values(r.abilities).every((a) => a.used > 0)) break;
  }
  return row;
}

/** Each card's printed text, type and cost, from the Oracle snapshot. */
function oracleText() {
  const oracle = new Map();
  for (const line of readFileSync(join(ENGINE, "data/oracle/cards.jsonl"), "utf8").split("\n")) {
    if (line === "") continue;
    const c = JSON.parse(line);
    const text = c.oracle_text ?? (c.faces ?? []).map((f) => f.oracle_text ?? "").join(" // ");
    const said = { text, type: c.type_line ?? "", cost: c.mana_cost ?? c.faces?.[0]?.mana_cost ?? "" };
    // By its whole name, and by its front face's, as the pool has it.
    for (const name of [c.name, c.name.split(" // ")[0]]) if (!oracle.has(name)) oracle.set(name, said);
  }
  return oracle;
}

/** What a finished census found never used, the most played first, with its
 * text and how far each board's search had it from passing. */
function report(file) {
  const rows = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9));
  const kind = flag("kind", null) === null ? null : new RegExp(flag("kind"), "i");
  const not = flag("not", null) === null ? null : new RegExp(flag("not"), "i");
  const from = Number(flag("from", "0"));
  const count = Number(flag("count", "40"));
  const gap = (b) => (b.margin === null || b.margin === undefined ? (b.listed ? "?" : "unlisted") : b.margin.toFixed(1));
  const shown = (list) => list.filter((x) => (kind === null || kind.test(x.text)) && (not === null || !not.test(x.text))).slice(from, from + count);
  const failed = rows.filter((r) => r.died || Object.values(r.boards).some((b) => b.error));
  if (failed.length > 0) console.log(`${failed.length} broke or ran out of time: ${failed.slice(0, 12).map((r) => r.name).join(", ")}`);
  if (rows[0]?.mode === "abilities") {
    const unused = [];
    let offered = 0;
    for (const r of rows) {
      const by = {};
      for (const [board, b] of Object.entries(r.boards)) {
        for (const [i, a] of Object.entries(b.abilities ?? {})) {
          const x = (by[i] ??= { offered: 0, used: 0, gaps: [] });
          x.offered += a.offered;
          x.used += a.used;
          x.gaps.push(`${board[0]}:${gap(a)}`);
        }
      }
      for (const [i, a] of Object.entries(by)) {
        if (a.offered === 0) continue;
        offered += 1;
        if (a.used === 0) unused.push({ rank: r.rank, name: r.name, gaps: a.gaps, text: registry.get(r.name).activated?.[i]?.text ?? "" });
      }
    }
    console.log(`${rows.length} cards, ${offered} abilities offered, ${unused.length} never used`);
    for (const x of shown(unused)) console.log(`#${x.rank} ${x.name} [${x.gaps.join(" ")}] ${x.text.slice(0, 200)}`);
    return;
  }
  const oracle = oracleText();
  const uncast = rows
    .filter((r) => !r.died && Object.values(r.boards).length > 0 && Object.values(r.boards).every((b) => b.cast === null))
    .filter((r) => Object.values(r.boards).some((b) => b.castable))
    .map((r) => ({ ...r, text: `${oracle.get(r.name)?.type ?? r.types} ${oracle.get(r.name)?.text ?? ""}` }));
  console.log(`${rows.length} cards, ${uncast.length} castable and never cast`);
  for (const r of shown(uncast)) {
    const o = oracle.get(r.name);
    const gaps = Object.entries(r.boards).map(([board, b]) => `${board[0]}:${b.castable ? gap(b) : "x"}`).join(" ");
    console.log(`#${r.rank} ${r.name} ${o?.cost ?? ""} [${o?.type ?? r.types}] ${gaps}\n     ${(o?.text ?? "").replaceAll("\n", " / ").slice(0, 260)}`);
  }
}

if (process.env.CENSUS_WORKER === "1") {
  process.on("message", (job) => process.send(census(job.name, job.mode)));
  process.send({ ready: true });
} else if (flag("report", null) !== null) {
  report(resolve(flag("report")));
} else if (flag("cards", null) !== null && LOG) {
  for (const name of flag("cards").split("|")) census(name.trim(), MODE);
} else {
  const { edhrecRankOf } = await import(pathToFileURL(join(dirname(DIST), "cards/edhrec-rank.js")).href);
  const rankOf = (name) => edhrecRankOf(name) ?? Infinity;
  let names = flag("cards", null)?.split("|").map((n) => n.trim());
  if (names === undefined || names === null) {
    const seen = new Set();
    names = [];
    for (const def of E.POOL_CARDS) {
      if (seen.has(def.name) || !registry.has(def.name)) continue;
      seen.add(def.name);
      if (def.types.includes("land") && MODE === "cast") continue;
      if (E.isDeckableCard !== undefined && !E.isDeckableCard(def)) continue;
      if (MODE === "abilities" && !(def.activated?.length > 0)) continue;
      names.push(def.name);
    }
    names.sort((a, b) => rankOf(a) - rankOf(b) || (a < b ? -1 : 1));
    names = names.slice(Number(flag("from", "0")), Number(flag("top", "2000")));
  }
  const out = resolve(flag("out", join(ROOT, `.scratch/bot-census/${MODE}.ndjson`)));
  mkdirSync(dirname(out), { recursive: true });
  const have = new Set();
  if (existsSync(out)) for (const line of readFileSync(out, "utf8").split("\n")) if (line.trim()) have.add(JSON.parse(line).name);
  const queue = names.filter((n) => !have.has(n));
  console.log(`${names.length} cards (${names.length - queue.length} done), mode ${MODE}; ranks known: ${names.filter((n) => rankOf(n) !== Infinity).length}`);
  const t0 = Date.now();
  let n = 0;
  const runWorker = () =>
    new Promise((done) => {
      let current = null;
      let child;
      let timer;
      const start = () => {
        child = fork(fileURLToPath(import.meta.url), args, { env: { ...process.env, CENSUS_WORKER: "1" }, stdio: ["ignore", "ignore", "ignore", "ipc"], execArgv: ["--max-old-space-size=1536"], windowsHide: true });
        child.on("message", (m) => {
          clearTimeout(timer);
          if (!m.ready) {
            current = null;
            appendFileSync(out, `${JSON.stringify({ ...m, rank: rankOf(m.name) })}\n`);
            n += 1;
            if (n % 100 === 0) console.log(`${n}/${queue.length + n} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
          }
          const name = queue.shift();
          if (name === undefined) {
            child.removeAllListeners("exit");
            child.kill();
            return done();
          }
          current = name;
          timer = setTimeout(() => child.kill(), 240_000);
          child.send({ name, mode: MODE });
        });
        child.on("exit", () => {
          clearTimeout(timer);
          if (current !== null) appendFileSync(out, `${JSON.stringify({ name: current, mode: MODE, rank: rankOf(current), died: true, boards: {} })}\n`);
          current = null;
          if (queue.length > 0) start();
          else done();
        });
      };
      start();
    });
  await Promise.all(Array.from({ length: Math.min(Number(flag("parallel", "5")), Math.max(1, queue.length)) }, runWorker));
  console.log(`${n} cards in ${((Date.now() - t0) / 60_000).toFixed(1)} min, in ${out}\n`);
  report(out);
}
