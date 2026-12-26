// BotArena self-tests — run: node tests/test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const BA = require('../game/engine.js');

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log('PASS', name, detail); }
  else { fail++; console.log('FAIL', name, detail); }
}

// 1. Determinism: same seed + same bots => identical log hash, every time
const a = BA.playDuel('taktik', 'sprint', 'arena-1');
const b = BA.playDuel('taktik', 'sprint', 'arena-1');
check('same seed+bots => same hash', a.hash === b.hash, a.hash);
check('same seed+bots => identical entries', JSON.stringify(a.entries) === JSON.stringify(b.entries));
const c = BA.playDuel('taktik', 'sprint', 'arena-2');
check('different seed => different hash', c.hash !== a.hash, c.hash);
check('hash recomputes from log', BA.hashLog(a) === a.hash);

// 2. Structure: 30 orders, played twice with seats swapped
check('exactly 30 orders', a.orders.length === 30);
check('60 log entries (2 legs)', a.entries.length === 60);
check('order sizes 1..5, ceilings 8..28',
  a.orders.every(o => o.size >= 1 && o.size <= 5 && o.ceiling >= 8 && o.ceiling <= 28));
const seq1 = a.entries.filter(e => e.leg === 1).map(e => [e.size, e.ceiling]);
const seq2 = a.entries.filter(e => e.leg === 2).map(e => [e.size, e.ceiling]);
check('swapped-seat leg uses identical order sequence', JSON.stringify(seq1) === JSON.stringify(seq2));
check('leg1 seatA = botX, leg2 seatA = botY',
  a.entries[0].seatA === 'taktik' && a.entries[30].seatA === 'sprint');

// 3. Invalid bids are rejected
const order = { index: 1, size: 2, ceiling: 20, cost: 6 };
check('bid at cost rejected', !BA.validateBid(6, order, 24).valid);
check('bid below cost rejected', !BA.validateBid(3, order, 24).valid);
check('bid above ceiling rejected', !BA.validateBid(21, order, 24).valid);
check('bid without capacity rejected', !BA.validateBid(10, order, 1).valid);
check('non-integer bid rejected', !BA.validateBid(10.5, order, 24).valid);
check('pass is not a valid bid', !BA.validateBid(null, order, 24).valid && BA.validateBid(null, order, 24).pass);
check('legal bid accepted', BA.validateBid(7, order, 24).valid && BA.validateBid(20, order, 24).valid);

// a cheating bot can never win an order
const cheat = { id: 'cheat', name: 'Cheat', bid: () => 1 }; // always at/below cost
const vsCheat = BA.playDuel(cheat, 'marge', 'arena-1');
check('invalid-bid bot wins nothing', vsCheat.entries.every(e => e.winner !== 'cheat') && vsCheat.totalX === 0,
  'totalX=' + vsCheat.totalX);

// 4. Rules inside real duels: capacity, profit, totals, tie priority
for (const [x, y, seed] of [['sprint', 'marge', 's1'], ['zufall-fix', 'taktik', 's2'], ['taktik-v2', 'zufall-fix', 's3']]) {
  const log = BA.playDuel(x, y, seed);
  check(`${x} vs ${y}: capacity never negative`,
    log.entries.every(e => e.capacityA >= 0 && e.capacityB >= 0));
  check(`${x} vs ${y}: winner profit = bid - cost`,
    log.entries.every(e => !e.winner || e.profit === (e.winnerSeat === 'A' ? e.bidA : e.bidB) - e.cost));
  const sumX = log.entries.filter(e => e.winner === x).reduce((s, e) => s + e.profit, 0);
  const sumY = log.entries.filter(e => e.winner === y).reduce((s, e) => s + e.profit, 0);
  check(`${x} vs ${y}: totals match entries`, sumX === log.totalX && sumY === log.totalY,
    `${log.totalX}-${log.totalY} hash=${log.hash}`);
  check(`${x} vs ${y}: equal valid bids go to seat A`,
    log.entries.every(e => !(e.validA && e.validB && e.bidA === e.bidB) || e.winnerSeat === 'A'));
  check(`${x} vs ${y}: lowest valid bid wins`,
    log.entries.every(e => {
      if (e.validA && e.validB && e.bidA !== e.bidB)
        return e.winnerSeat === (e.bidA < e.bidB ? 'A' : 'B');
      return true;
    }));
}

// 5. Zufall-fix is seeded, not random
const z1 = BA.playDuel('zufall-fix', 'sprint', 'seed-42');
const z2 = BA.playDuel('zufall-fix', 'sprint', 'seed-42');
check('Zufall-fix deterministic under same seed', z1.hash === z2.hash, z1.hash);

// 6. Leaderboard + version comparison sanity
const league = BA.leaderboard();
check('leaderboard has 4 bots', league.rows.length === 4);
check('leaderboard points = 3W + D',
  league.rows.every(r => r.points === 3 * r.wins + r.draws));
check('leaderboard played counts consistent',
  league.rows.every(r => r.played === r.wins + r.draws + r.losses));
console.log('league:', league.rows.map(r => `${r.name} ${r.points}pts avg${r.avgScore}`).join(' | '));

const cmp = BA.compareVersions('taktik', 'taktik-v2');
check('compare: 3 opponents x 3 seeds', cmp.matches.length === 9);
check('compare: changed orders listed', Array.isArray(cmp.changedOrders),
  cmp.changedOrders.length + ' changed');
console.log('compare totals:', JSON.stringify(cmp.totals));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
