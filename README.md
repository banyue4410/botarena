# BotArena

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/banyue4410/botarena/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/banyue4410/botarena/reward.svg)

A replayable duel arena for autonomous bots. Two bot strategies fight sealed-bid
auctions over 30 delivery orders; the identical order sequence is then replayed
with seats swapped. Everything is deterministic: same seed + same bots = exactly
the same duel log, proven by a short hash shown on screen.

Static files only. No build step, no network requests, runs offline in desktop Chrome.

## Open the app

Open `game/index.html` in a desktop browser (double-click works, `file://` is fine).

Deep links for screenshots/sharing, e.g.
`game/index.html?screen=replay&step=18&seed=arena-1&x=taktik&y=sprint`
(`screen` = arena | replay | leaderboard | compare | developer).

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity units**
  and pays at most **8–28 points** (the price ceiling).
- Each bot starts with **24 capacity units**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity. Each submits one hidden integer bid, or passes.
- A bid is valid only **above cost** (3 points per capacity unit), **not above
  the ceiling**, and with **enough capacity** left. Invalid bids are rejected
  and shown with the reason.
- The **lowest valid bid wins**; equal bids go to the fixed seat priority (seat A).
- The winner spends the capacity and earns **its own bid minus its cost**.
- Every order sequence is played **twice with seats swapped**. Higher total
  score wins the duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — pick bot X, bot Y and a seed; play, pause, step
   forward/back through all 60 orders (both legs) with bids, winner, capacity
   and running score visible.
2. **Replay** — open any finished duel from its seed, step order by order, and
   read why each order was won or lost. Seed and duel-log hash are on screen.
3. **Leaderboard** — round-robin of all built-in bots (every pair, both seat
   orders, seeds `arena-1`…`arena-5`): wins/draws/losses, league points
   (3 per win, 1 per draw) and average score.
4. **Version comparison** — run version X and version Y against the same three
   opponents on the same seeds; see score differences and the exact orders
   where the result changed.
5. **Developer** — the bot interface, plus JSON export/import of a full duel
   log (import re-computes and verifies the hash).

## Built-in bots (all deterministic)

| Bot | Behaviour |
| --- | --- |
| **Sprint** | Bids low (cost + 55% of spread) to win volume. |
| **Marge** | Bids near the ceiling (cost + 90% of spread) to protect margin. |
| **Taktik** | Adapts to remaining capacity per remaining order: cheaper when capacity is plentiful, dearer when scarce. |
| **Taktik v2** | A more aggressive revision, used by the version-comparison screen. |
| **Zufall-fix** | Seeded pseudo-random bid between cost+1 and the ceiling. |

## Bot interface

A bot is a JavaScript object with a `bid(state)` function returning an integer
bid or `null` to pass:

```js
const MyBot = {
  id: 'my-bot', name: 'MyBot', version: '1.0',
  bid(state) {
    const { order, capacityLeft, ordersLeft, score, seat, rng, history } = state;
    if (capacityLeft < order.size) return null;   // pass
    const scarce = capacityLeft < ordersLeft * 2;
    return order.cost + (scarce ? 4 : 1);          // must be > cost, <= ceiling
  }
};
```

`state.order` is `{ index, size, ceiling, cost }`. `state.rng` is a seeded
`[0,1)` generator — use it instead of `Math.random` to stay deterministic.

### Add your bot

Add it to the `BOTS` registry in `game/engine.js` (and to `BUILTIN_IDS` if it
should join the leaderboard), or pass the object directly:
`BotArena.playDuel(MyBot, 'sprint', 'arena-1')` in Node or the browser console.

## Determinism

Orders and per-bot RNG streams derive only from the seed (xmur3 string hash +
mulberry32). No `Math.random`, no clock, no network. The duel-log hash is a
12-hex cyrb53 hash of the canonical log (seed, bots, orders, every bid/winner/
profit/capacity/score, totals).

## Tests

```sh
node tests/test.mjs
```

38 checks: same seed+bots ⇒ identical hash and entries; swapped-seat leg uses
the identical order sequence; invalid bids (≤ cost, > ceiling, insufficient
capacity, non-integer) are rejected and a cheating bot wins nothing; capacity,
profit, totals and tie priority hold across duels; leaderboard and comparison
invariants.

## Repository layout

```
game/index.html   the app (open this)
game/engine.js    deterministic engine + built-in bots (browser & Node)
game/app.js       UI for the five screens
tests/test.mjs    self-tests
main.ts           Node 22 entry: writes game/, screenshots/, dossier.json to /output
screenshots/      arena, replay, leaderboard, version comparison
dossier.json      entry metadata
LICENSE           MIT
```

## License

MIT — see `LICENSE`.
