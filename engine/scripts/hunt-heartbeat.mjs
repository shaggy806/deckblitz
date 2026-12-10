// A screen `bot:hunt` runs says on stderr when its game reaches a new turn,
// so the hunt can tell a game still moving on a big board (slow, stopped at
// `--game-minutes` and not a finding) from one stuck inside a turn (a hang).
// Silent unless the hunt set HUNT_HEARTBEAT.

export const HEARTBEAT_MARK = "@@hunt-turn ";

const on = process.env.HUNT_HEARTBEAT === "1";

/** Say the game has reached `turn`. */
export function heartbeat(turn) {
  if (on) process.stderr.write(`${HEARTBEAT_MARK}${turn}\n`);
}

/** Pass a child's heartbeat lines on as they come (its other output is kept by the caller). */
export function forwardHeartbeats(chunk) {
  if (!on) return;
  for (const line of String(chunk).split("\n")) if (line.startsWith(HEARTBEAT_MARK)) process.stderr.write(`${line}\n`);
}
