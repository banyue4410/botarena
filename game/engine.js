/* BotArena deterministic engine — pure JS, no network, no dependencies.
   Works in the browser (window.BotArena) and in Node (module.exports). */
(function (global) {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  /* ---------- seeded PRNG (xmur3 hash + mulberry32) ---------- */
  function xmur3(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rngFromSeed(seed) {
    return mulberry32(xmur3(String(seed))());
  }

  /* ---------- orders ---------- */
  function generateOrders(seed) {
    var rng = rngFromSeed('orders:' + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      var size = 1 + Math.floor(rng() * 5); // 1..5 capacity units
      var cost = COST_PER_UNIT * size;
      var lo = Math.max(8, cost + 1); // ceiling 8..28, always winnable
      var ceiling = lo + Math.floor(rng() * (28 - lo + 1));
      orders.push({ index: i + 1, size: size, ceiling: ceiling, cost: cost });
    }
    return orders;
  }

  /* ---------- bid validation ---------- */
  function validateBid(bid, order, capacityLeft) {
    if (bid === null || bid === undefined) return { valid: false, pass: true, reason: 'pass' };
    if (typeof bid !== 'number' || !Number.isInteger(bid))
      return { valid: false, pass: false, reason: 'not an integer bid' };
    if (capacityLeft < order.size)
      return { valid: false, pass: false, reason: 'not enough capacity (' + capacityLeft + ' < ' + order.size + ')' };
    if (bid <= order.cost)
      return { valid: false, pass: false, reason: 'bid ' + bid + ' is not above cost ' + order.cost };
    if (bid > order.ceiling)
      return { valid: false, pass: false, reason: 'bid ' + bid + ' is above ceiling ' + order.ceiling };
    return { valid: true, pass: false, reason: 'valid' };
  }

  /* ---------- built-in bots ----------
     Bot interface: function(state) -> integer bid | null (pass)
     state = { order:{index,size,ceiling,cost}, capacityLeft, ordersLeft,
               score, seat:'A'|'B', rng:()=>[0,1), history:[...] }        */
  function clampBid(bid, order, capacityLeft) {
    if (capacityLeft < order.size) return null;
    bid = Math.round(bid);
    if (bid <= order.cost) bid = order.cost + 1;
    if (bid > order.ceiling) bid = order.ceiling;
    return bid > order.cost ? bid : null;
  }

  var BOTS = {
    sprint: {
      id: 'sprint', name: 'Sprint', version: '1.0',
      blurb: 'Bids low (cost + 55% of spread) to win volume. Small margin, maximum orders.',
      bid: function (s) { var spread = s.order.ceiling - s.order.cost;
        return clampBid(s.order.cost + Math.max(1, Math.ceil(spread * 0.55)), s.order, s.capacityLeft); }
    },
    marge: {
      id: 'marge', name: 'Marge', version: '1.0',
      blurb: 'Bids near the ceiling to protect margin. Wins rarely, earns well.',
      bid: function (s) {
        var spread = s.order.ceiling - s.order.cost;
        return clampBid(s.order.cost + Math.ceil(spread * 0.9), s.order, s.capacityLeft);
      }
    },
    taktik: {
      id: 'taktik', name: 'Taktik', version: '1.0',
      blurb: 'Adapts to remaining capacity vs orders left: cheap when capacity is plentiful, dear when scarce.',
      bid: function (s) {
        var perOrder = s.capacityLeft / Math.max(1, s.ordersLeft); // capacity units per remaining order
        var spread = s.order.ceiling - s.order.cost;
        var frac = perOrder > 1.4 ? 0.35 : perOrder > 0.8 ? 0.55 : 0.8;
        return clampBid(s.order.cost + Math.max(1, Math.ceil(spread * frac)), s.order, s.capacityLeft);
      }
    },
    'taktik-v2': {
      id: 'taktik-v2', name: 'Taktik', version: '2.0',
      blurb: 'Taktik v2: more aggressive late — dumps remaining capacity in the final orders.',
      bid: function (s) {
        var perOrder = s.capacityLeft / Math.max(1, s.ordersLeft);
        var spread = s.order.ceiling - s.order.cost;
        var frac;
        if (s.ordersLeft <= 3 && s.capacityLeft > s.ordersLeft * 3) frac = 0.1; // spend capacity that would waste
        else frac = perOrder > 1.4 ? 0.3 : perOrder > 0.8 ? 0.5 : 0.75;
        return clampBid(s.order.cost + Math.max(1, Math.ceil(spread * frac)), s.order, s.capacityLeft);
      }
    },
    'zufall-fix': {
      id: 'zufall-fix', name: 'Zufall-fix', version: '1.0',
      blurb: 'Seeded pseudo-random bid between cost+1 and the ceiling. Same seed, same bids.',
      bid: function (s) {
        var spread = s.order.ceiling - s.order.cost;
        return clampBid(s.order.cost + 1 + Math.floor(s.rng() * spread), s.order, s.capacityLeft);
      }
    }
  };
  var BUILTIN_IDS = ['sprint', 'marge', 'taktik', 'zufall-fix'];

  function resolveBot(bot) {
    if (typeof bot === 'string') {
      if (!BOTS[bot]) throw new Error('unknown bot: ' + bot);
      return BOTS[bot];
    }
    if (bot && typeof bot.bid === 'function') return bot;
    throw new Error('bot must be a built-in id or {id,name,bid(state)}');
  }

  /* ---------- one leg: seatA vs seatB over the order sequence ---------- */
  function playLeg(botSeatA, botSeatB, orders, seed, leg) {
    var A = resolveBot(botSeatA), B = resolveBot(botSeatB);
    var cap = { A: START_CAPACITY, B: START_CAPACITY };
    var score = { A: 0, B: 0 };
    var won = { A: 0, B: 0 };
    var rngs = {
      A: rngFromSeed('bot:' + seed + ':leg' + leg + ':' + A.id + ':seatA'),
      B: rngFromSeed('bot:' + seed + ':leg' + leg + ':' + B.id + ':seatB')
    };
    var entries = [];
    orders.forEach(function (order, i) {
      var bids = {}, checks = {};
      [['A', A], ['B', B]].forEach(function (pair) {
        var seat = pair[0], bot = pair[1];
        var state = {
          order: order, capacityLeft: cap[seat],
          ordersLeft: orders.length - i, score: score[seat],
          seat: seat, rng: rngs[seat], history: entries.slice()
        };
        var bid;
        try { bid = bot.bid(state); } catch (e) { bid = null; }
        bids[seat] = (bid === undefined ? null : bid);
        checks[seat] = validateBid(bids[seat], order, cap[seat]);
      });
      var winnerSeat = null, reason;
      if (checks.A.valid && checks.B.valid) {
        if (bids.A < bids.B) { winnerSeat = 'A'; reason = A.name + ' bid lower (' + bids.A + ' < ' + bids.B + ')'; }
        else if (bids.B < bids.A) { winnerSeat = 'B'; reason = B.name + ' bid lower (' + bids.B + ' < ' + bids.A + ')'; }
        else { winnerSeat = 'A'; reason = 'equal bids (' + bids.A + ') — fixed seat priority gives it to seat A (' + A.name + ')'; }
      } else if (checks.A.valid) {
        winnerSeat = 'A';
        reason = B.name + (checks.B.pass ? ' passed' : ' bid invalid: ' + checks.B.reason) + ', so ' + A.name + ' wins unopposed';
      } else if (checks.B.valid) {
        winnerSeat = 'B';
        reason = A.name + (checks.A.pass ? ' passed' : ' bid invalid: ' + checks.A.reason) + ', so ' + B.name + ' wins unopposed';
      } else {
        reason = 'no valid bid (' + A.name + ': ' + checks.A.reason + '; ' + B.name + ': ' + checks.B.reason + ') — order unfilled';
      }
      var profit = 0;
      if (winnerSeat) {
        profit = bids[winnerSeat] - order.cost;
        cap[winnerSeat] -= order.size;
        score[winnerSeat] += profit;
        won[winnerSeat] += 1;
      }
      entries.push({
        leg: leg, orderIndex: order.index, size: order.size,
        ceiling: order.ceiling, cost: order.cost,
        seatA: A.id, seatB: B.id,
        bidA: bids.A, bidB: bids.B,
        validA: checks.A.valid, validB: checks.B.valid,
        noteA: checks.A.reason, noteB: checks.B.reason,
        winnerSeat: winnerSeat,
        winner: winnerSeat ? (winnerSeat === 'A' ? A.id : B.id) : null,
        profit: profit,
        capacityA: cap.A, capacityB: cap.B,
        scoreA: score.A, scoreB: score.B,
        reason: reason
      });
    });
    return { entries: entries, scoreA: score.A, scoreB: score.B, wonA: won.A, wonB: won.B, capacityA: cap.A, capacityB: cap.B };
  }

  /* ---------- duel: same sequence twice, seats swapped ---------- */
  function playDuel(botX, botY, seed) {
    var X = resolveBot(botX), Y = resolveBot(botY);
    var orders = generateOrders(seed);
    var leg1 = playLeg(X, Y, orders, seed, 1); // X in seat A
    var leg2 = playLeg(Y, X, orders, seed, 2); // seats swapped
    var totalX = leg1.scoreA + leg2.scoreB;
    var totalY = leg1.scoreB + leg2.scoreA;
    var log = {
      app: 'BotArena', version: 1, seed: String(seed),
      botX: X.id, botY: Y.id,
      orders: orders,
      legs: [leg1, leg2],
      entries: leg1.entries.concat(leg2.entries),
      totalX: totalX, totalY: totalY,
      winner: totalX > totalY ? X.id : totalY > totalX ? Y.id : null,
      result: totalX > totalY ? X.name + ' wins ' + totalX + '–' + totalY
        : totalY > totalX ? Y.name + ' wins ' + totalY + '–' + totalX
        : 'Draw ' + totalX + '–' + totalY
    };
    log.hash = hashLog(log);
    return log;
  }

  /* ---------- stable hash of the duel log (cyrb53) ---------- */
  function canonical(log) {
    return JSON.stringify({
      seed: log.seed, botX: log.botX, botY: log.botY,
      orders: log.orders.map(function (o) { return [o.size, o.ceiling]; }),
      entries: log.entries.map(function (e) {
        return [e.leg, e.orderIndex, e.bidA, e.bidB, e.winner, e.profit, e.capacityA, e.capacityB, e.scoreA, e.scoreB];
      }),
      totalX: log.totalX, totalY: log.totalY
    });
  }
  function hashLog(log) {
    var str = canonical(log);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var hex = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
    return hex.slice(0, 12);
  }

  /* ---------- leaderboard: round-robin, both seat orders via duels ---------- */
  function leaderboard(seeds) {
    seeds = seeds && seeds.length ? seeds : ['arena-1', 'arena-2', 'arena-3', 'arena-4', 'arena-5'];
    var table = {};
    BUILTIN_IDS.forEach(function (id) {
      table[id] = { id: id, name: BOTS[id].name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, totalScore: 0, avgScore: 0 };
    });
    var duels = [];
    for (var i = 0; i < BUILTIN_IDS.length; i++) {
      for (var j = i + 1; j < BUILTIN_IDS.length; j++) {
        seeds.forEach(function (seed) {
          // both seat orders: duel already swaps seats per leg; also run mirrored pairing
          [[BUILTIN_IDS[i], BUILTIN_IDS[j]], [BUILTIN_IDS[j], BUILTIN_IDS[i]]].forEach(function (pair) {
            var log = playDuel(pair[0], pair[1], seed);
            duels.push({ seed: String(seed), botX: pair[0], botY: pair[1], totalX: log.totalX, totalY: log.totalY, winner: log.winner, hash: log.hash });
            var tx = table[pair[0]], ty = table[pair[1]];
            tx.played++; ty.played++;
            tx.totalScore += log.totalX; ty.totalScore += log.totalY;
            if (log.winner === pair[0]) { tx.wins++; ty.losses++; tx.points += 3; }
            else if (log.winner === pair[1]) { ty.wins++; tx.losses++; ty.points += 3; }
            else { tx.draws++; ty.draws++; tx.points += 1; ty.points += 1; }
          });
        });
      }
    }
    var rows = BUILTIN_IDS.map(function (id) {
      var r = table[id];
      r.avgScore = r.played ? Math.round((r.totalScore / r.played) * 10) / 10 : 0;
      return r;
    }).sort(function (a, b) { return b.points - a.points || b.avgScore - a.avgScore; });
    return { seeds: seeds.map(String), rows: rows, duels: duels };
  }

  /* ---------- version comparison ---------- */
  function compareVersions(botX, botY, opponents, seeds) {
    opponents = opponents && opponents.length ? opponents : ['sprint', 'marge', 'zufall-fix'];
    seeds = seeds && seeds.length ? seeds : ['arena-1', 'arena-2', 'arena-3'];
    var X = resolveBot(botX), Y = resolveBot(botY);
    var matches = [], changed = [];
    var totals = { xWins: 0, yWins: 0, draws: 0, xScore: 0, yScore: 0 };
    opponents.forEach(function (opp) {
      seeds.forEach(function (seed) {
        var lx = playDuel(X, opp, seed);
        var ly = playDuel(Y, opp, seed);
        matches.push({
          opponent: opp, seed: String(seed),
          xTotal: lx.totalX, oppVsX: lx.totalY, xHash: lx.hash,
          yTotal: ly.totalX, oppVsY: ly.totalY, yHash: ly.hash
        });
        totals.xScore += lx.totalX; totals.yScore += ly.totalX;
        var xWon = lx.winner === X.id, yWon = ly.winner === Y.id;
        if (xWon && !yWon) totals.xWins++;
        else if (yWon && !xWon) totals.yWins++;
        else totals.draws++;
        lx.entries.forEach(function (ex, k) {
          var ey = ly.entries[k];
          // winner from the compared bot's perspective
          var wx = ex.winner === X.id ? 'compared' : ex.winner ? 'opponent' : 'none';
          var wy = ey.winner === Y.id ? 'compared' : ey.winner ? 'opponent' : 'none';
          if (wx !== wy || ex.profit !== ey.profit) {
            changed.push({
              opponent: opp, seed: String(seed), leg: ex.leg, orderIndex: ex.orderIndex,
              size: ex.size, ceiling: ex.ceiling,
              xOutcome: wx, yOutcome: wy, xProfit: ex.profit, yProfit: ey.profit
            });
          }
        });
      });
    });
    return { botX: X.id, botY: Y.id, opponents: opponents, seeds: seeds.map(String), matches: matches, changedOrders: changed, totals: totals };
  }

  var api = {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    BOTS: BOTS, BUILTIN_IDS: BUILTIN_IDS,
    generateOrders: generateOrders, validateBid: validateBid,
    playLeg: playLeg, playDuel: playDuel, hashLog: hashLog,
    leaderboard: leaderboard, compareVersions: compareVersions, rngFromSeed: rngFromSeed
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== 'undefined' ? window : globalThis);
