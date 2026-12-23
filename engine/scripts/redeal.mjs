// Reshuffled deals of a position, and a score read as a chance of winning:
// what `bot:regret` and `bot:judge --deals` play one answer against another
// over. Moved here from bot-regret.mjs (2026-12-20) when the judge took them
// up; the behaviour is unchanged.

/** A score as a chance of winning, fitted to 24 games of average decks
 * (2026-12-17: 3,106 positions). A player out of the game scores about
 * -1,000,000 (0 here), the winner as much above (1). */
export const chanceOf = (score) => 1 / (1 + Math.exp(0.5 - score / 60));

/** A small seeded generator: the same seed, the same deal. */
export const rng = (seed) => {
  let x = (Math.imul(seed + 1, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  return () => {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
};

export const shuffled = (cards, roll) => {
  const out = [...cards];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Our library in another order, every other hand and library dealt again,
 * whatever is pending, and the dice to come: what `me` can't know, drawn afresh. Mutates
 * `s`, a copy of the state (`Game.snapshot()`). */
export const redeal = (s, me, roll) => {
  for (const p of s.turnOrder) {
    const zones = s.zones.perPlayer[p], hand = p === me ? 0 : zones.hand.length;
    const pool = shuffled(p === me ? zones.library : [...zones.hand, ...zones.library], roll);
    if (p !== me) zones.hand = pool.slice(0, hand);
    zones.library = pool.slice(hand);
    for (const id of zones.hand) s.objects[id].zone = "hand";
    for (const id of zones.library) s.objects[id].zone = "library";
  }
  // And what the game's own dice, coins and random discards will come to: left
  // as it was, one d20 came up the same in all of a run's deals and was counted
  // as that many results (2026-12-23).
  s.rngState = Math.floor(roll() * 2 ** 32);
  return s;
};
