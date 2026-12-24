# What a read of the whole code found, 2026-12-23

Twelve agents read the engine, the bots, the server, the client and the tools for refactors that pay for themselves now
(the user: "dispatch a swarm of agents to read the codebase for refactoring"): the same logic written twice, code whose
cost grows with the square of the board, dead code. They only read. 110 findings, 78 of them a case where two copies
answer differently (`POSSIBLE BUG`). Ninety-three are fixed (`COMPLETED.md`, "Code health"); **17 are left here**.

**How far to trust them.** Nearly every claim that was turned into a test failed as described; the few that didn't were wrong
in a part (one of the four facts a blink was said to lose). Line numbers are `dea78bb3f`'s; go by the function names, and look first whether a later fix has
been there.

**To take one:** write the test that fails first, fix it, delete its section here in the same commit, and its file once it
is empty.

| Left | What |
|---|---|
| `game-1.md` 5, `rules-core.md` 6, `slow.md` 9 | one job: some seventy scans for one kind of static, 29 of which drop an ability gained after the permanent lost its own. A commoner case than those they give: a commander under Darksteel Mutation whose Background (Scion of Halaster) enters afterwards |
| `client.md` 3, 9 | the table measured again every frame, the likely cause of the slow laptop's long ones; an open History drawn whole at every update |
| `slow.md` 1, 7, `game-2.md` 3, 6 | what a trigger costs, and the order triggers are placed in |
| `game-3.md` 7 | mass effects differ in whether their filter knows its source |
| `bots-main.md` 10, `bots-rest.md` 10, `rules-core.md` 9, `game-3.md` 8, `effects.md` 9 | dead code, and the bots' settings judged and left off (the user said yes to deleting them, `dangerHold` and the two `opposing...` weights excepted) |
| `scripts.md` 5, 7 | twenty-five hand-written pools; the fuzzer's second copy of the log's words |

Each file's last sections (smaller things not written up, what was looked at and left) are still there.
