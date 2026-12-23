# What a read of the whole code found, 2026-12-23

Twelve agents read the engine, the bots, the server, the client and the tools for refactors that pay for themselves now
(the user: "dispatch a swarm of agents to read the codebase for refactoring"): the same logic written twice, code whose
cost grows with the square of the board, dead code. They only read. 110 findings, 78 of them a case where two copies
answer differently (`POSSIBLE BUG`). Twelve are fixed (`COMPLETED.md`, "Code health"); **98 are left here**, four of
those partly done.

**How far to trust them.** Nine rules claims were turned into tests that day and all nine failed as described, with the
wrong number the report gave; four client claims were clicked through and were right. The rest is unrun. Line numbers are
`dea78bb3f`'s; go by the function names.

**To take one:** write the test that fails first, fix it, delete its section here in the same commit, and its file once it
is empty. A bot finding changes play, so it needs the gate and a `bot:diff`. Overlaps are named in the text (`game-1.md` 5
with `rules-core.md` 6, `bots-main.md` 2 and 3 with `bots-rest.md` 3 and 6).

| File | Area | Left |
|---|---|---|
| `game-1.md` to `game-4.md` | `game.ts`, a quarter each | 28 |
| `effects.md`, `rules-core.md` | effects, targets, filters; characteristics, mana, combat, decisions | 15 |
| `slow.md` | what a big board makes the engine do more than once | 10 |
| `bots-main.md`, `bots-rest.md` | `controller.ts` and `eval-bot.ts`; the rest of `bot/` | 20 |
| `client.md`, `server.md` | the page; rooms, tables and the room worker | 15 |
| `scripts.md` | benches, surveys, tools | 10 |

## What I would take first

Small and sure unless it says otherwise.

**Rules a player can meet**
- Cascade given to an X spell counts X as 0 (`game-3` 3).
- An opponent picks what your Clone copies as it enters (`game-3` 2).
- A discard, and "unless you discard", where Tamiyo forbids it (`game-4` 2).
- A delayed "whenever that creature deals damage" fires once per thing hit: Tamiyo, Field Researcher (`game-2` 2).
- Rakdos Charm's damage is one event per creature (`game-4` 4).
- Courser of Kruphix without its abilities still shows the top card (`rules-core` 4).
- A static gained after a permanent lost its abilities does nothing, in 29 scans (`game-1` 5, medium, mostly deleting).

**What a player sees**
- The stop at declare blockers doesn't see Boros Charm, Cryptic Command and 304 more (`effects` 1).
- A rematch or a table dealt again loses stops and bot speed (`server` 2).
- Left solo games are rewritten every second for good, and a second tab saves over the first's (`server` 3).
- A folded tile's picks, badges and history links (`client` 5, 6).

**Bots**
- Combo pieces with two faces never match in a room: 1,990 decisive combos (`bots-rest` 1).
- v2 takes our own creatures for the blockers of a Siege of ours (`bots-main` 1).
- Indestructible forgotten where v1 decides an attack, which every look-ahead plays by (`bots-main` 2, `bots-rest` 3).
- Galvanic Blast reads as 6 damage, 4 and 2 added up (`effects` 2).
- A bot casting with sneak always returns its oldest attacker (`rules-core` 3).

**Speed**
- One cache region in each of three functions for the bots' swing back, read at nearly every attack weighed (`slow` 2).
- State-based actions checked twice after every resolution in a live game (`slow` 5).
- A seat's legal actions worked out four to six times a priority window (`server` 4).
- The table measured again every frame, the likely cause of the slow laptop's long ones (`client` 3, medium).

**Tools**
- Five bot tools seat a bot that knows 92 combos where a room's knows them all (`scripts` 1).
- Reshuffled deals keep the game's dice (`scripts` 3, one line).

**The user's word first:** about 600 lines of settings judged and left off (`bots-main` 10), the weight tuner and its
champions (`scripts` 8), EDHREC's salt scores (`scripts` 9).
