#!/usr/bin/env node
// The prompt review: every kind of question the game puts to a player, drawn
// on the real game screen and written out to read — to judge, many at a time,
// whether each makes sense to someone looking at it (the `prompt-review`
// skill says how). Three steps, each its own script:
//
//   1. engine/scripts/prompt-harvest.mjs — kept live games replayed (and/or
//      fresh v1 games): every decision put to a seat, with that seat's view and
//      offers, grouped by its shape and a few of each kept.
//   2. client/e2e/prompt-render.mjs — each one drawn on the dev build's
//      `/prompt-gallery` in headless Chromium, the banner, popups, buttons and
//      lit cards read off.
//   3. here — the two joined with the asking card's Oracle text and what the
//      engine offered (ids as card names), identical screens folded together,
//      and written as Markdown in parts of `--part` entries.
//
//   npm run prompts -- [kept game files or day folders…] [--days 3]
//       [--decks "A,B,C,D" --seeds 1-4 --max-turns 30] [--per 2]
//       [--out .scratch/prompts/<name>] [--shots] [--reuse 5173] [--part 60]
//       [--kinds choose-targets,discard] [--skip-render] [--seen <earlier run>]
//
// --days N takes the newest N day folders of `games/` (`npm run games:pull`).
// --seen skips the decision shapes an earlier run's folder already drew
// (repeatable), so a run over more games draws only what's new.
// --skip-render redoes step 3 alone over an earlier run's files (with --out).
// Needs engine, protocol and server built.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const callerDir = process.env.INIT_CWD ?? process.cwd()
const args = process.argv.slice(2)
const inputs = []
const harvestArgs = []
let days = 0
let out = null
let shots = false
let reuse = null
let part = 60
let kinds = null
let skipRender = false
for (let i = 0; i < args.length; i += 1) {
  const a = args[i]
  if (a === '--days') days = Number(args[++i])
  else if (a === '--decks' || a === '--seeds' || a === '--max-turns' || a === '--per') harvestArgs.push(a, args[++i])
  else if (a === '--seen') {
    // An earlier run (its folder or its snapshots.jsonl): its shapes aren't drawn again.
    const p = resolve(callerDir, args[++i])
    harvestArgs.push('--seen', existsSync(p) && statSync(p).isDirectory() ? join(p, 'snapshots.jsonl') : p)
  } else if (a === '--out') out = resolve(callerDir, args[++i])
  else if (a === '--shots') shots = true
  else if (a === '--reuse') reuse = args[++i]
  else if (a === '--part') part = Number(args[++i])
  else if (a === '--kinds') kinds = new Set(args[++i].split(','))
  else if (a === '--skip-render') skipRender = true
  else if (a === '--help' || a === '-h') {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 25).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'))
    process.exit(0)
  } else if (a.startsWith('--')) {
    console.error(`unknown flag ${a}`)
    process.exit(2)
  } else inputs.push(a)
}

// Kept games: files, day folders, and the newest `--days` folders.
const files = []
const addPath = (p) => {
  const full = resolve(callerDir, p)
  if (!existsSync(full)) return console.error(`no such file or folder: ${p}`)
  if (statSync(full).isDirectory()) {
    for (const f of readdirSync(full).sort()) if (f.endsWith('.json.gz') || f.endsWith('.json')) files.push(join(full, f))
  } else files.push(full)
}
for (const p of inputs) addPath(p)
if (days > 0) {
  const gamesDir = join(root, 'games')
  const dayDirs = existsSync(gamesDir) ? readdirSync(gamesDir).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort() : []
  for (const d of dayDirs.slice(-days)) addPath(join(gamesDir, d))
}
if (!skipRender && files.length === 0 && !harvestArgs.includes('--decks')) {
  console.error('prompts: nothing to play — give kept games (files, day folders, --days N) or --decks (--help)')
  process.exit(2)
}
if (out === null) {
  if (skipRender) {
    console.error('prompts: --skip-render needs the --out of an earlier run')
    process.exit(2)
  }
  out = join(root, '.scratch', 'prompts', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'))
}
mkdirSync(out, { recursive: true })
const snapshotsFile = join(out, 'snapshots.jsonl')
const renderedFile = join(out, 'rendered.jsonl')

const run = (label, cmd, cmdArgs, cwd) => {
  console.log(`\n— ${label}`)
  const r = spawnSync(cmd, cmdArgs, { cwd, stdio: 'inherit' })
  if (r.status !== 0) {
    console.error(`${label} failed (exit ${r.status})`)
    process.exit(r.status ?? 1)
  }
}

if (!skipRender) {
  // A long list of games goes through a file, not the command line (Windows
  // caps a command at 32K characters).
  const listFile = join(out, 'games.txt')
  writeFileSync(listFile, files.join('\n'))
  run('harvest', process.execPath, [join(root, 'engine', 'scripts', 'prompt-harvest.mjs'), '--out', out, '--list', listFile, ...harvestArgs], root)
  run('render', process.execPath, [
    join(root, 'client', 'e2e', 'prompt-render.mjs'),
    '--in', snapshotsFile,
    '--out', renderedFile,
    ...(shots ? ['--shots', join(out, 'shots')] : []),
    ...(reuse !== null ? ['--reuse', reuse] : []),
  ], root)
}

// ---------------------------------------------------------------- the digest

console.log('\n— digest')
const readJsonl = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l))
const snapshots = new Map(readJsonl(snapshotsFile).map((s) => [s.id, s]))
const rendered = readJsonl(renderedFile)

/** The Oracle text of each card a decision names, from the offline snapshot. */
function oracleFor(names) {
  const wanted = new Set(names)
  const found = new Map()
  const text = readFileSync(join(root, 'engine', 'data', 'oracle', 'cards.jsonl'), 'utf8')
  for (const line of text.split('\n')) {
    const m = /^\{"name":"((?:[^"\\]|\\.)*)"/.exec(line)
    if (m === null) continue
    const name = JSON.parse(`"${m[1]}"`)
    const faces = name.split(' // ')
    if (!wanted.has(name) && !faces.some((f) => wanted.has(f))) continue
    const card = JSON.parse(line)
    const faces2 = card.faces ?? card.card_faces
    const body = faces2
      ? faces2.map((f) => `${f.name} (${f.type_line}): ${f.oracle_text ?? ''}`).join(' // ')
      : `(${card.type_line}) ${card.oracle_text ?? ''}`
    for (const n of [name, ...faces]) if (wanted.has(n) && !found.has(n)) found.set(n, body.replace(/\n/g, ' / '))
  }
  return found
}

const ID = /^[a-z]+-\d+$/
/** An offer as words: object ids as the card names the view gives them,
 * long lists cut, the bots' own tables dropped. */
function named(value, view, depth = 0) {
  if (typeof value === 'string') {
    if (!ID.test(value)) return value
    const o = view.objects?.[value]
    return o === undefined ? value : (o.copyOf ?? o.cardName ?? 'a face-down card')
  }
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    const items = value.slice(0, 8).map((v) => named(v, view, depth + 1))
    return value.length > 8 ? [...items, `… ${value.length - 8} more`] : items
  }
  if (depth > 5) return '{…}'
  const o = {}
  for (const [k, v] of Object.entries(value)) {
    if (k === 'worth' || k === 'whose' || k === 'player' || k === 'scores' || k === 'hint') continue
    o[ID.test(k) ? named(k, view) : k] = named(v, view, depth + 1)
  }
  return o
}

const offerText = (snap) => {
  const decision = snap.actions.filter((a) => a.kind !== 'pass-priority' && a.kind !== 'concede')
  const text = JSON.stringify(named(decision.length > 0 ? decision : snap.actions, snap.view))
  return text.length > 900 ? `${text.slice(0, 900)} …` : text
}

/** What the screen showed, as the key identical screens fold on (counts blurred). */
const screenKey = (snap, r) =>
  JSON.stringify([snap.kind, snap.source, r.hung ?? null, r.banner, r.bannerButtons, r.dialogs.map((d) => [d.label, d.text, d.buttons]), r.menus]).replace(/\d+/g, '#')

const groups = new Map()
for (const r of rendered) {
  const snap = snapshots.get(r.id)
  if (snap === undefined) continue
  if (kinds !== null && !kinds.has(snap.kind)) continue
  const key = screenKey(snap, r)
  const g = groups.get(key)
  if (g === undefined) groups.set(key, { snap, r, times: 1, ids: [r.id] })
  else {
    g.times += 1
    g.ids.push(r.id)
  }
}
const entries = [...groups.values()].sort(
  (a, b) => a.snap.kind.localeCompare(b.snap.kind) || String(a.snap.source).localeCompare(String(b.snap.source)) || a.r.id - b.r.id,
)
const oracle = oracleFor(entries.map((e) => e.snap.source).filter((s) => s !== null))

const quote = (s) => (s === null || s === '' ? '—' : `“${s}”`)
function entryText(e, n) {
  const { snap, r } = e
  const who = `${snap.seat}${snap.person === true ? ' (a person)' : snap.person === false ? ' (a bot)' : ''}`
  const lines = [
    `### ${n}. ${snap.kind}${snap.source !== null ? ` — ${snap.source}` : ''}`,
    `- Where: ${snap.origin}, turn ${snap.turn} (${snap.step}), asked of ${who}; screen id ${r.id}${e.times > 1 ? ` (and ${e.times - 1} more alike: ${e.ids.slice(1, 6).join(', ')}${e.ids.length > 6 ? ' …' : ''})` : ''}`,
  ]
  if (r.hung !== undefined) lines.push(`- HUNG: ${r.hung} — draw it alone (\`--only ${r.id}\`) before calling it a bug`)
  if (snap.source !== null) lines.push(`- Card: ${oracle.get(snap.source) ?? '(no Oracle text found)'}`)
  if (r.stack.length > 0) lines.push(`- Stack (top last): ${r.stack.join(' ‖ ')}`)
  lines.push(`- Banner: ${quote(r.banner)}${r.bannerButtons.length > 0 ? ` — buttons: ${r.bannerButtons.join(' | ')}` : ''}`)
  if (r.bannerTitle !== null && r.bannerTitle !== r.banner) lines.push(`- Banner tooltip: ${quote(r.bannerTitle)}`)
  for (const d of r.dialogs) {
    lines.push(`- Popup${d.label !== '' ? ` “${d.label}”` : ''}: ${quote(d.text)}${d.buttons.length > 0 ? ` — buttons: ${d.buttons.join(' | ')}` : ''}${d.cards.length > 0 ? ` — cards: ${d.cards.slice(0, 15).join(', ')}${d.cards.length > 15 ? ` … ${d.cards.length - 15} more` : ''}` : ''}`)
  }
  for (const m of r.menus) lines.push(`- Menu: ${quote(m)}`)
  if (r.clickable.length > 0 || r.players.length > 0) {
    lines.push(`- Lit to click: ${[...r.clickable, ...r.players.map((p) => `player ${p}`)].join(', ')}`)
  }
  if (r.toast !== '') lines.push(`- Notice: ${quote(r.toast)}`)
  if (r.errors.length > 0) lines.push(`- Page errors: ${r.errors.join(' ‖ ')}`)
  lines.push(`- Engine offered: \`${offerText(snap)}\``)
  return lines.join('\n')
}

const byKind = new Map()
for (const e of entries) byKind.set(e.snap.kind, (byKind.get(e.snap.kind) ?? 0) + 1)
const parts = []
for (let i = 0; i < entries.length; i += part) parts.push(entries.slice(i, i + part))
const partFiles = parts.map((_, i) => join(out, `digest-${String(i + 1).padStart(2, '0')}.md`))
parts.forEach((p, i) => {
  const head = `# Prompt review, part ${i + 1} of ${parts.length}\n\nEach entry is one question the game put to a player, as the screen showed it. Read it as that player would: see the \`prompt-review\` skill for what to look for.\n\n`
  writeFileSync(partFiles[i], head + p.map((e, j) => entryText(e, i * part + j + 1)).join('\n\n') + '\n')
})
const index = [
  `# Prompt review — ${new Date().toISOString().slice(0, 10)}`,
  '',
  `${rendered.length} decisions drawn; ${entries.length} different screens after folding identical ones.`,
  '',
  '| kind | screens |',
  '|---|---|',
  ...[...byKind].sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`),
  '',
  ...partFiles.map((f) => `- ${relative(out, f)}`),
  '',
  `A screenshot of any entry: \`node client/e2e/prompt-render.mjs --in "${relative(root, snapshotsFile).startsWith('..') ? snapshotsFile : relative(root, snapshotsFile)}" --out <file> --shots <dir> --only <screen id>\` (from the repo root).`,
].join('\n')
writeFileSync(join(out, 'index.md'), `${index}\n`)
console.log(`${entries.length} different screens in ${parts.length} part(s) → ${join(out, 'index.md')}`)
