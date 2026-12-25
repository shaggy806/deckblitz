# What a read of the whole code found, 2026-12-23

Twelve agents read the engine, the bots, the server, the client and the tools for refactors that pay for themselves now
(the user: "dispatch a swarm of agents to read the codebase for refactoring"): the same logic written twice, code whose
cost grows with the square of the board, dead code. They only read. 110 findings, 78 of them a case where two copies
answer differently (`POSSIBLE BUG`). **All 110 are worked** (`COMPLETED.md`, "Code health"), the last eleven on 2026-12-24. A finding's
section went as it was fixed (`git log -- docs/code-read-2026-12-23`).

Nearly every claim that was turned into a test failed as described; the few that didn't were wrong in a part. Kept, since nobody has judged
them: each file's last section, of smaller things not written up and what was looked at and left.
