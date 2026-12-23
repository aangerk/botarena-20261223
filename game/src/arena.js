// BotArena core engine — pure, deterministic, no DOM, no network.
// The same seed and the same two bots always produce the same duel log,
// in the browser and under Node (the test suite imports this file).

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.BotArena = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ORDERS_PER_LEG = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  // --- deterministic randomness -------------------------------------------
  // FNV-1a over the seed text, then mulberry32. No Math.random anywhere.
  function hashText(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
  function rngFrom(seedText) {
    var a = hashText(String(seedText)) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Short readable fingerprint of a duel log: 8 hex digits. It covers
  // every field of every entry plus the order list, in a fixed field
  // order, so editing any part of an exported log breaks the hash.
  function logHash(log) {
    var canonical = JSON.stringify({
      seed: log.seed, botA: log.botA, botB: log.botB, nameA: log.nameA, nameB: log.nameB,
      orders: (log.orders || []).map(function (o) { return [o.index, o.size, o.ceiling, o.cost]; }),
      entries: log.entries.map(function (e) {
        return [e.leg, e.index, e.size, e.ceiling, e.cost, e.bidA, e.bidB, e.validA, e.validB,
          e.whyA, e.whyB, e.winner, e.profit, e.reason, e.capA, e.capB, e.scoreA, e.scoreB, e.seatA];
      }),
      leg1: log.leg1, leg2: log.leg2, totalA: log.totalA, totalB: log.totalB, winner: log.winner,
    });
    var h1 = hashText(canonical);
    var h2 = hashText(canonical.split('').reverse().join(''));
    return ('0000000' + ((h1 ^ h2) >>> 0).toString(16)).slice(-8);
  }

  // --- orders ---------------------------------------------------------------
  // 30 orders: size 1..5, ceiling 8..28. The ceiling is drawn above cost
  // (3/unit) so most orders are contestable, then clamped into 8..28.
  function makeOrders(seed) {
    var rng = rngFrom('orders:' + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_LEG; i++) {
      var size = 1 + Math.floor(rng() * 5);
      var headroom = 1 + Math.floor(rng() * 14); // 1..14 points above cost
      var ceiling = Math.min(28, Math.max(8, COST_PER_UNIT * size + headroom));
      orders.push({ index: i, size: size, ceiling: ceiling, cost: COST_PER_UNIT * size });
    }
    return orders;
  }

  // --- built-in bots ----------------------------------------------------------
  // Bot interface: { id, name, tagline, create(seed, seat) -> { bid(state) } }
  // state = { orderIndex, ordersLeft, size, ceiling, cost, capacityLeft, seat }
  // bid returns an integer bid, or null to pass. A bid is valid only when
  // cost < bid <= ceiling and capacityLeft >= size; anything else is
  // recorded as invalid and treated as a pass.
  function clampBid(want, s) {
    if (s.capacityLeft < s.size) return null;
    var bid = Math.round(want);
    if (bid <= s.cost) bid = s.cost + 1;
    if (bid > s.ceiling) return null; // cannot profit at any valid price
    return bid;
  }
  function bot(id, name, tagline, bidFn) {
    return {
      id: id, name: name, tagline: tagline,
      create: function (seed, seat) {
        var rng = rngFrom('bot:' + id + ':' + seed + ':seat' + seat);
        return { bid: function (state) { return bidFn(state, rng); } };
      },
    };
  }

  var BOTS = [
    bot('sprint', 'Sprint', 'Bids cost+1 to win volume; burns capacity fast.', function (s) {
      return clampBid(s.cost + 1, s);
    }),
    bot('marge', 'Marge', 'Bids 85% of the ceiling; few wins, fat margin each.', function (s) {
      return clampBid(Math.floor(s.ceiling * 0.85), s);
    }),
    bot('taktik', 'Taktik', 'Adapts margin to scarcity: capacity left vs orders left.', function (s) {
      if (s.capacityLeft < s.size) return null;
      var scarcity = s.capacityLeft / Math.max(1, s.ordersLeft); // units per order left
      var margin = scarcity > 1.1 ? 1 : scarcity > 0.7 ? 3 : scarcity > 0.45 ? 5 : 8;
      // Late in the leg unused capacity is worthless: spend it.
      if (s.ordersLeft <= 4) margin = 1;
      return clampBid(s.cost + margin, s);
    }),
    bot('lotse', 'Lotse', 'Value-density pilot: only sails when profit/unit >= 2.', function (s) {
      var want = s.cost + 2 * s.size;
      if (want > s.ceiling) return null;
      return clampBid(want, s);
    }),
    bot('endspurt', 'Endspurt', 'Hoards capacity early, undercuts everyone late.', function (s) {
      if (s.ordersLeft > 12) return clampBid(Math.floor(s.ceiling * 0.9), s);
      if (s.ordersLeft > 6) return clampBid(s.cost + 3, s);
      return clampBid(s.cost + 1, s);
    }),
    bot('zufall', 'Zufall-fix', 'Seeded pseudo-random bids; same seed, same bids.', function (s, rng) {
      if (s.capacityLeft < s.size) return null;
      if (rng() < 0.18) return null; // sometimes sits out
      var span = s.ceiling - s.cost;
      if (span < 1) return null;
      return s.cost + 1 + Math.floor(rng() * span);
    }),
  ];
  var customBots = [];
  function allBots() { return BOTS.concat(customBots); }
  function findBot(id) {
    var list = allBots();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function registerBot(def) {
    customBots = customBots.filter(function (b) { return b.id !== def.id; });
    customBots.push(def);
    return def;
  }
  // A version of a bot with every bid shifted by `offset` points (the
  // version-comparison screen). Passes stay passes; validity is re-checked
  // by the engine, so an offset can push a bid invalid — that is the point.
  function shiftedBot(base, offset) {
    return {
      id: base.id + (offset >= 0 ? '+' : '') + offset,
      name: base.name + ' ' + (offset >= 0 ? '+' : '') + offset,
      tagline: base.tagline,
      create: function (seed, seat) {
        var inner = base.create(seed, seat);
        return { bid: function (state) {
          var b = inner.bid(state);
          return b === null || b === undefined ? null : b + offset;
        } };
      },
    };
  }

  // --- duel engine ------------------------------------------------------------
  function judgeBid(raw, s) {
    if (raw === null || raw === undefined) return { bid: null, valid: false, why: 'passed' };
    if (!Number.isInteger(raw)) return { bid: raw, valid: false, why: 'invalid: not an integer' };
    if (s.capacityLeft < s.size) return { bid: raw, valid: false, why: 'invalid: not enough capacity (' + s.capacityLeft + ' < ' + s.size + ')' };
    if (raw <= s.cost) return { bid: raw, valid: false, why: 'invalid: bid ' + raw + ' is not above cost ' + s.cost };
    if (raw > s.ceiling) return { bid: raw, valid: false, why: 'invalid: bid ' + raw + ' above ceiling ' + s.ceiling };
    return { bid: raw, valid: true, why: 'valid' };
  }

  // One leg: seat0 vs seat1 over the same 30 orders. Entries are written
  // from the duel's point of view (bot A / bot B), whichever seat they hold.
  function runLeg(orders, defA, defB, seed, leg) {
    var aIsSeat0 = leg === 1;
    var instA = defA.create(seed, aIsSeat0 ? 0 : 1);
    var instB = defB.create(seed, aIsSeat0 ? 1 : 0);
    var capA = START_CAPACITY, capB = START_CAPACITY, scoreA = 0, scoreB = 0;
    var entries = [];
    orders.forEach(function (order, i) {
      var base = { orderIndex: i, ordersLeft: ORDERS_PER_LEG - i, size: order.size, ceiling: order.ceiling, cost: order.cost };
      var stateA = Object.assign({}, base, { capacityLeft: capA, seat: aIsSeat0 ? 0 : 1 });
      var stateB = Object.assign({}, base, { capacityLeft: capB, seat: aIsSeat0 ? 1 : 0 });
      var ja = judgeBid(instA.bid(stateA), stateA);
      var jb = judgeBid(instB.bid(stateB), stateB);
      var winner = null, profit = 0, reason;
      if (ja.valid && jb.valid) {
        if (ja.bid < jb.bid) { winner = 'A'; reason = defA.name + ' undercut ' + ja.bid + ' < ' + jb.bid; }
        else if (jb.bid < ja.bid) { winner = 'B'; reason = defB.name + ' undercut ' + jb.bid + ' < ' + ja.bid; }
        else {
          winner = aIsSeat0 ? 'A' : 'B';
          reason = 'tie at ' + ja.bid + ' — fixed seat priority (seat 0) decides for ' + (winner === 'A' ? defA.name : defB.name);
        }
      } else if (ja.valid) {
        winner = 'A'; reason = defB.name + ' ' + jb.why + '; ' + defA.name + ' takes it at ' + ja.bid;
      } else if (jb.valid) {
        winner = 'B'; reason = defA.name + ' ' + ja.why + '; ' + defB.name + ' takes it at ' + jb.bid;
      } else {
        reason = 'no valid bid — ' + defA.name + ' ' + ja.why + ', ' + defB.name + ' ' + jb.why + '; order unfilled';
      }
      if (winner === 'A') { profit = ja.bid - order.cost; capA -= order.size; scoreA += profit; }
      if (winner === 'B') { profit = jb.bid - order.cost; capB -= order.size; scoreB += profit; }
      entries.push({
        leg: leg, index: i, size: order.size, ceiling: order.ceiling, cost: order.cost,
        bidA: ja.bid, bidB: jb.bid, validA: ja.valid, validB: jb.valid,
        whyA: ja.why, whyB: jb.why, winner: winner, profit: profit, reason: reason,
        capA: capA, capB: capB, scoreA: scoreA, scoreB: scoreB,
        seatA: aIsSeat0 ? 0 : 1,
      });
    });
    return { entries: entries, scoreA: scoreA, scoreB: scoreB, capA: capA, capB: capB };
  }

  // Full duel: the order sequence is played twice, seats swapped.
  function runDuel(seed, idA, idB, defs) {
    var defA = (defs && defs.A) || findBot(idA);
    var defB = (defs && defs.B) || findBot(idB);
    if (!defA || !defB) throw new Error('unknown bot: ' + (!defA ? idA : idB));
    var orders = makeOrders(seed);
    var leg1 = runLeg(orders, defA, defB, seed, 1);
    var leg2 = runLeg(orders, defA, defB, seed, 2);
    var totalA = leg1.scoreA + leg2.scoreA;
    var totalB = leg1.scoreB + leg2.scoreB;
    var log = {
      app: 'BotArena', version: 1, seed: String(seed),
      botA: defA.id, botB: defB.id, nameA: defA.name, nameB: defB.name,
      orders: orders, entries: leg1.entries.concat(leg2.entries),
      leg1: { scoreA: leg1.scoreA, scoreB: leg1.scoreB },
      leg2: { scoreA: leg2.scoreA, scoreB: leg2.scoreB },
      totalA: totalA, totalB: totalB,
      winner: totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw',
    };
    log.hash = logHash(log);
    return log;
  }

  // --- leaderboard --------------------------------------------------------------
  // Round-robin: every ordered pair (both seat orders) on its own seed.
  function leaderboard(baseSeed) {
    var bots = allBots();
    var rows = {};
    bots.forEach(function (b) {
      rows[b.id] = { id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 };
    });
    var duels = [];
    bots.forEach(function (a) {
      bots.forEach(function (b) {
        if (a.id === b.id) return;
        var seed = baseSeed + ':' + a.id + '-vs-' + b.id;
        var log = runDuel(seed, a.id, b.id);
        duels.push(log);
        var ra = rows[a.id], rb = rows[b.id];
        ra.played++; rb.played++;
        ra.scoreFor += log.totalA; ra.scoreAgainst += log.totalB;
        rb.scoreFor += log.totalB; rb.scoreAgainst += log.totalA;
        if (log.winner === 'A') { ra.wins++; rb.losses++; ra.points += 3; }
        else if (log.winner === 'B') { rb.wins++; ra.losses++; rb.points += 3; }
        else { ra.draws++; rb.draws++; ra.points += 1; rb.points += 1; }
      });
    });
    var table = Object.keys(rows).map(function (id) {
      var r = rows[id];
      r.avgScore = r.played ? r.scoreFor / r.played : 0;
      r.avgMargin = r.played ? (r.scoreFor - r.scoreAgainst) / r.played : 0;
      return r;
    }).sort(function (x, y) {
      return y.points - x.points || y.avgMargin - x.avgMargin || y.avgScore - x.avgScore || (x.name < y.name ? -1 : 1);
    });
    return { baseSeed: String(baseSeed), table: table, duels: duels };
  }

  // --- version comparison ---------------------------------------------------------
  // Version X and Y face the same three opponents on the same seeds.
  // Returns per-opponent totals plus every order whose outcome changed.
  function compareVersions(defX, defY, opponentIds, seeds) {
    var perOpponent = [], changed = [], totalX = 0, totalY = 0, winsX = 0, winsY = 0, draws = 0;
    opponentIds.forEach(function (oppId) {
      var row = { opponent: oppId, scoreX: 0, scoreY: 0, oppVsX: 0, oppVsY: 0, duels: [] };
      seeds.forEach(function (seed) {
        var logX = runDuel(seed, defX.id, oppId, { A: defX });
        var logY = runDuel(seed, defY.id, oppId, { A: defY });
        row.scoreX += logX.totalA; row.oppVsX += logX.totalB;
        row.scoreY += logY.totalA; row.oppVsY += logY.totalB;
        row.duels.push({ seed: seed, hashX: logX.hash, hashY: logY.hash });
        if (logX.winner === 'A') winsX++; else if (logX.winner === 'B') draws += 0;
        if (logY.winner === 'A') winsY++;
        logX.entries.forEach(function (ex, i) {
          var ey = logY.entries[i];
          var outX = ex.winner === 'A' ? '+' + ex.profit : ex.winner === 'B' ? 'lost' : 'unfilled';
          var outY = ey.winner === 'A' ? '+' + ey.profit : ey.winner === 'B' ? 'lost' : 'unfilled';
          if (outX !== outY) { // result changed, not merely the bid number
            changed.push({
              opponent: oppId, seed: seed, leg: ex.leg, index: ex.index,
              size: ex.size, ceiling: ex.ceiling,
              bidX: ex.bidA, bidY: ey.bidA, outX: outX, outY: outY,
            });
          }
        });
      });
      totalX += row.scoreX; totalY += row.scoreY;
      perOpponent.push(row);
    });
    return { perOpponent: perOpponent, changed: changed, totalX: totalX, totalY: totalY, winsX: winsX, winsY: winsY };
  }

  return {
    ORDERS_PER_LEG: ORDERS_PER_LEG, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    BOTS: BOTS, allBots: allBots, findBot: findBot, registerBot: registerBot, shiftedBot: shiftedBot,
    makeOrders: makeOrders, runDuel: runDuel, runLeg: runLeg, judgeBid: judgeBid,
    leaderboard: leaderboard, compareVersions: compareVersions,
    logHash: logHash, rngFrom: rngFrom, hashText: hashText,
  };
});
