# Testing notes: looking at the client, and what breaks a run

Practical notes for checking the client live. Written 2026-12-15 from session notes. The commands are
in `client/CLAUDE.md` and `docs/architecture/client.md`.

## Looking at a board

Use `node client/e2e/run-check.mjs` rather than the desktop app's browser pane. While the pane is
hidden its screenshots are an 800x600 corner of the page and animations are caught part-way; its DOM
tools still work, for a computed style or a hover.

- `run-check.mjs "<manual check title>"` or `--scenario board.json`, then steps. `--reuse` uses a running
  dev-rooms and Vite, `--size 1920x1080` sets the window, `--shots <dir>` writes a full-size PNG a step.
- A scenario is `{ seats, cards: [{ key, name, owner, zone }], active, step, libraryFill }`. For an
  upkeep trigger, start in the end step before it.
- Sizes to check: about 768 px tall, 1920x1080 and 2560x1440, at two and four players. For touch, use
  Playwright's device descriptors, not a narrow desktop window.

## Playwright

- **Change nothing it serves while it runs**: no edits under `client/src` or `client/public`
  (`updates.json` included), and no rebuilt `dist`. The pages hot-reload under test. On 2026-12-10 ten
  tests failed that way, in clusters at the times of the edits. Docs, `server/src` and one server test
  file are fine. Several failures in a row with tiny screenshots mean this, not a bug.
- **Beside other sessions or worktrees, give it ports of its own**: `E2E_WEB_PORT`, `E2E_SERVER_PORT`
  and `E2E_CONTROL_PORT`. With any set it never reuses a running server.
- Under load it fails on page setup and tutorial timeouts. Run a failure alone before believing it.
- Find a failing test by its title: the line numbers it reports can be well off.
- A new player decision gets a test that plays it through a dev room, with its screenshots looked at.

## The low-end laptop

The weakest machine to plan for (4 threads, 1366x768) can be driven through Claude in Chrome, which
lists it as a second browser.

- Tell it by its 4 cores and its network address: its name in the list isn't fixed.
- Ask for Chrome in front, plugged in, screen awake and untouched. A hidden tab draws no frames, and a
  sleeping screen draws one a second.
- Measure inside the page: long tasks, long animation frames and the gaps between frames, with "Let a
  bot play for me" for a real game. Scripts stop at 45 s, so wait in steps of about 42. Timings vary a lot:
  take two.
- Between runs, clear the `mtg-local-rooms` IndexedDB from a page that isn't the app (`/favicon.svg`).
- To try a build without deploying: `npm run build -w client`, `npx vite preview --host 0.0.0.0 --port
  4321` in `client/`, `node dist/index.js` in `server/`, and open this PC's address on the laptop.
  `npm run play:browsers -w engine -- --serve 4321` serves a harness the same way.
- The extension blocks a script result containing the tab's address with its query string. CSS
  uppercases some buttons, so match `innerText`.
