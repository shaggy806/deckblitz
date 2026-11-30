#!/usr/bin/env node
// The second half of the prompt review (`scripts/prompts.mjs`): draws each
// decision `engine/scripts/prompt-harvest.mjs` saved on the real game screen
// (the dev build's `/prompt-gallery`, `src/dev/PromptGallery.tsx`) and reads
// off what a player is shown — the decision banner's words and buttons, any
// popup or dialog over the board, an open menu, which cards and players are
// lit to be clicked — one line a decision.
//
//   node client/e2e/prompt-render.mjs --in snapshots.jsonl --out rendered.jsonl
//       [--port 5194] [--reuse 5173] [--shots <dir>] [--size 1366x768] [--only 12,40]
//
// Starts Vite on a port of its own (5194) and stops it after, unless --reuse
// names a dev server already up. Nothing leaves the machine: every request to
// another host (card art) is refused. --shots also saves a screenshot of each,
// `<id>.png`. Needs engine and protocol built (the page imports their dist).

import { spawn } from 'node:child_process'
import { createReadStream, createWriteStream, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const clientDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const callerDir = process.env.INIT_CWD ?? process.cwd()
const args = process.argv.slice(2)
const opts = { in: null, out: null, port: 5194, reuse: null, shots: null, size: { width: 1366, height: 768 }, only: null }
for (let i = 0; i < args.length; i += 1) {
  const a = args[i]
  if (a === '--in') opts.in = resolve(callerDir, args[++i])
  else if (a === '--out') opts.out = resolve(callerDir, args[++i])
  else if (a === '--port') opts.port = Number(args[++i])
  else if (a === '--reuse') opts.reuse = /^\d+$/.test(args[i + 1] ?? '') ? Number(args[++i]) : 5173
  else if (a === '--shots') opts.shots = resolve(callerDir, args[++i])
  else if (a === '--only') opts.only = new Set(args[++i].split(',').map(Number))
  else if (a === '--size') {
    const m = /^(\d+)x(\d+)$/.exec(args[++i] ?? '')
    if (m === null) throw new Error('--size takes a width and a height, as 1920x1080')
    opts.size = { width: Number(m[1]), height: Number(m[2]) }
  } else if (a === '--help' || a === '-h') {
    console.log('node client/e2e/prompt-render.mjs --in snapshots.jsonl --out rendered.jsonl [--port 5194] [--reuse 5173] [--shots dir] [--size 1366x768] [--only 1,2]')
    process.exit(0)
  } else {
    console.error(`unknown argument ${a}`)
    process.exit(2)
  }
}
if (opts.in === null || opts.out === null) {
  console.error('prompt-render: give --in and --out (--help)')
  process.exit(2)
}
if (opts.shots !== null) mkdirSync(opts.shots, { recursive: true })

const port = opts.reuse ?? opts.port
const origin = `http://127.0.0.1:${port}`

/** Waits for the dev server to answer, as long as a minute. */
async function waitForServer() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const res = await fetch(`${origin}/prompt-gallery`)
      if (res.ok) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`no dev server at ${origin}`)
}

let vite = null
if (opts.reuse === null) {
  // Vite's own script under this Node: no shell between, so it stops with a kill.
  const viteBin = resolve(clientDir, '..', 'node_modules', 'vite', 'bin', 'vite.js')
  vite = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: clientDir,
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  vite.stderr.on('data', (d) => process.stderr.write(`[vite] ${d}`))
}
const stopVite = () => {
  if (vite === null) return
  vite.kill()
  vite = null
}
process.on('exit', stopVite)
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopVite()
    process.exit(130)
  })
}

/** Reads the screen: everything a player is shown of the decision. */
function readScreen() {
  // The words as laid out on screen (`innerText`, so spacing is the
  // screen's), with the parts matching `drop` left out: hidden for the read
  // and put back, all in one go, before the page draws again. A mana symbol
  // is an image: its alt text ("{G}") stands for it.
  const liveText = (el, drop = null) => {
    if (el === null) return ''
    const hidden = []
    const added = []
    if (drop !== null) {
      for (const d of el.querySelectorAll(drop)) {
        hidden.push([d, d.style.display])
        d.style.display = 'none'
      }
    }
    for (const sym of el.querySelectorAll('img[alt], svg[aria-label]')) {
      const t = document.createTextNode(sym.getAttribute('alt') ?? sym.getAttribute('aria-label') ?? '')
      sym.after(t)
      added.push(t)
    }
    const text = el.innerText ?? el.textContent ?? ''
    for (const t of added) t.remove()
    for (const [d, display] of hidden) d.style.display = display
    return text.replace(/\s+/g, ' ').trim()
  }
  const words = (el) => liveText(el)
  const visible = (el) => el.getClientRects().length > 0
  const buttonsOf = (box) =>
    [...new Set(
      [...box.querySelectorAll('button, [role="button"], select, input')]
        .filter(visible)
        .filter((b) => !b.matches('.card-tile') && b.closest('.card-tile, .zone-viewer-card') === null)
        .map((b) => {
          if (b.tagName === 'SELECT') return `[select: ${[...b.options].map((o) => o.text).join(' / ')}]`
          if (b.tagName === 'INPUT') return `[${b.type} input${b.value ? ` = ${b.value}` : ''}]`
          const label = words(b) || b.getAttribute('aria-label') || b.getAttribute('title') || ''
          return label === '' ? '' : `${label}${b.disabled ? ' (off)' : ''}`
        })
        .filter((t) => t !== ''),
    )]
  const banner = document.querySelector('.decision-banner')
  const tileName = (el) => words(el.querySelector('.ct-name')) || el.getAttribute('aria-label') || (el.querySelector('.card-back') ? 'face-down' : '?')
  // A box's own words, without its cards' (each tile carries its whole rules
  // text: the cards are listed by name beside them) and, for the banner, its
  // buttons' (listed beside them too).
  const ownWords = (box, drop = '.card-tile, .card-back, .keyword-tips') => liveText(box, drop)
  const dialogs = [...document.querySelectorAll('[role="dialog"], .mulligan-modal')]
    .filter(visible)
    .filter((box) => box.closest('.decision-banner') === null)
    .map((box) => {
      // Visible tiles only: a double-faced card keeps its other face's tile hidden in it.
      const cards = [...box.querySelectorAll('.card-tile')]
        .filter(visible)
        .map((t) => `${tileName(t)}${t.classList.contains('dimmed') ? " (can't pick)" : ''}`)
      const text = ownWords(box)
      return {
        label: box.getAttribute('aria-label') ?? '',
        text: text.length > 600 ? `${text.slice(0, 600)} …` : text,
        buttons: buttonsOf(box),
        cards,
      }
    })
  const menus = [...document.querySelectorAll('[role="menu"]')].filter(visible).map((m) => words(m))
  // What the decision lights to be clicked: cards in hand (`.card-tile`), on
  // the board (`.mini-tile`), in the command zone, on the stack; and players'
  // panels. Named as the tile labels itself; from the view by the tile's
  // object id only where it shows no label (a land's tilted tile). Never by
  // `copyOf` first: Sakashima the Impostor copying Indomitable Ancients is
  // labelled Sakashima on the screen.
  const view = window.deckblitzView?.view ?? null
  const nameById = (id) => {
    const o = id === null || view === null ? undefined : view.objects[id]
    return o === undefined ? null : (o.faceName ?? o.cardName ?? 'face-down')
  }
  const clickable = [...document.querySelectorAll('.card-tile.clickable, .mini-tile.clickable, .commander-tile.clickable, .stack-entry.targetable')]
    .filter((t) => t.closest('[role="dialog"]') === null && visible(t))
    .map((t) => {
      const host = t.closest('[data-obj-id], [data-obj-ids], [data-stack-id]')
      const id = host?.getAttribute('data-obj-id') ?? host?.getAttribute('data-obj-ids')?.split(' ')[0] ?? host?.getAttribute('data-stack-id') ?? null
      const label = words(t.querySelector('.mt-banner-text, .ct-name'))
      return label !== '' ? label : (nameById(id) ?? tileName(t))
    })
  const players = [...document.querySelectorAll('.player-panel.targetable')].map((p) => words(p.querySelector('.pp-name')) || p.getAttribute('data-player-id') || '?')
  const tip = document.querySelector('.decision-banner [title]')?.getAttribute('title') ?? null
  // The stack as drawn, top last: each entry's label (whose, "Bob's
  // ability", "prompted by" for the card asking) and its card.
  const stack = [...document.querySelectorAll('.stack-entry')].map((e) =>
    [words(e.querySelector('.stack-entry-label')), tileName(e)].filter((p) => p !== '').join(' | '),
  )
  return {
    banner: banner === null ? null : ownWords(banner, '.card-tile, .card-back, .keyword-tips, button, select, input'),
    bannerButtons: banner === null ? [] : buttonsOf(banner),
    bannerTitle: tip,
    dialogs,
    menus,
    stack,
    clickable: [...new Set(clickable)],
    players,
    priorityBar: words(document.querySelector('.priority-actions')),
    toast: words(document.querySelector('.error-toast, .toast')),
  }
}

async function main() {
  if (opts.reuse === null) console.log(`starting Vite on ${origin} …`)
  await waitForServer()
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: opts.size })
  // Nothing goes anywhere but this dev server (card art comes from elsewhere).
  await context.route(
    (url) => url.host !== `127.0.0.1:${port}` && url.protocol.startsWith('http'),
    (route) => route.abort(),
  )
  // Not a first visit (`usage.ts`).
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem('deckblitz.visited', '1')
    } catch {
      // storage blocked
    }
  })
  const pageErrors = []
  /** A fresh page on the gallery, waiting for its first decision. */
  const openGallery = async () => {
    const p = await context.newPage()
    p.on('pageerror', (e) => pageErrors.push(String(e.message ?? e).split('\n')[0]))
    p.on('console', (m) => {
      // The refused art requests aren't the page's errors.
      if (m.type() === 'error' && !m.text().includes('net::ERR_FAILED')) pageErrors.push(m.text().split('\n')[0].slice(0, 300))
    })
    await p.goto(`${origin}/prompt-gallery`)
    await p.waitForFunction(() => window.deckblitzPrompt !== undefined, null, { timeout: 120_000 })
    return p
  }
  let page = await openGallery()

  /** One decision drawn and read: until it's up (a banner, a popup), then
   * until the screen stops changing, as long as 4 s. */
  const draw = async (snap) => {
    await page.evaluate((s) => window.deckblitzPrompt.show(s), { id: snap.id, seat: snap.seat, view: snap.view, actions: snap.actions })
    let last = ''
    let still = 0
    let screen = null
    for (let i = 0; i < 40 && still < 3; i += 1) {
      await page.waitForTimeout(100)
      screen = await page.evaluate(readScreen)
      const key = JSON.stringify(screen)
      const up = screen.banner !== null || screen.dialogs.length > 0
      still = up && key === last ? still + 1 : 0
      last = key
    }
    if (opts.shots !== null) await page.screenshot({ path: join(opts.shots, `${snap.id}.png`) })
    return screen
  }

  const out = createWriteStream(opts.out)
  const lines = createInterface({ input: createReadStream(opts.in), crlfDelay: Infinity })
  let n = 0
  let blank = 0
  const hung = []
  const started = Date.now()
  for await (const line of lines) {
    if (line.trim() === '') continue
    const snap = JSON.parse(line)
    if (opts.only !== null && !opts.only.has(snap.id)) continue
    // A fresh page every 50: one page mounting screen after screen grew past
    // a gigabyte by the two hundredth and stopped answering (2026-11-30),
    // where each of those screens alone drew in a moment.
    if (n > 0 && n % 50 === 0) {
      await page.close().catch(() => {})
      page = await openGallery()
    }
    pageErrors.length = 0
    // A screen that never settles — the page stuck in a loop — is a finding
    // in itself: noted, and the page thrown away for a fresh one.
    let timer
    const screen = await Promise.race([
      draw(snap).catch((error) => ({ failed: String(error?.message ?? error).split('\n')[0] })),
      new Promise((done) => (timer = setTimeout(() => done(null), 20_000))),
    ])
    clearTimeout(timer)
    if (screen === null || screen.failed !== undefined) {
      hung.push(snap.id)
      const why = screen === null ? 'the page stopped answering (20 s): stuck drawing this decision' : `the page failed: ${screen.failed}`
      out.write(`${JSON.stringify({ id: snap.id, hung: why, banner: null, bannerButtons: [], bannerTitle: null, dialogs: [], menus: [], stack: [], clickable: [], players: [], priorityBar: '', toast: '', errors: [...new Set(pageErrors)] })}\n`)
      await page.close().catch(() => {})
      page = await openGallery()
    } else {
      if (screen.banner === null && screen.dialogs.length === 0) blank += 1
      out.write(`${JSON.stringify({ id: snap.id, ...screen, errors: [...new Set(pageErrors)] })}\n`)
    }
    n += 1
    if (n % 25 === 0) console.log(`  ${n} drawn (${Math.round((Date.now() - started) / 1000)} s)`)
  }
  await new Promise((done) => out.end(done))
  await browser.close()
  console.log(`${n} decisions drawn, ${blank} with nothing up${hung.length > 0 ? `, ${hung.length} hung the page (${hung.join(', ')})` : ''} → ${opts.out}`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(stopVite)
