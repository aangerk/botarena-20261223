// BotArena UI — five screens over the deterministic engine in arena.js.
(function () {
  'use strict';
  var A = window.BotArena;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  var state = {
    screen: 'arena',
    duel: null,        // log currently in Arena
    arenaIdx: 0,       // entries revealed so far (0..60)
    playing: false, timer: null,
    replay: null, replayIdx: 0,
    imported: null,
  };

  // ---------- shared rendering ----------
  function setFingerprint(log) {
    $('fp-seed').textContent = log ? log.seed : '—';
    $('fp-hash').textContent = log ? log.hash : '—';
  }
  function setFingerprintText(seed, hash) {
    $('fp-seed').textContent = seed;
    $('fp-hash').textContent = hash;
  }
  function botOptions(sel, selected) {
    sel.innerHTML = A.allBots().map(function (b) {
      return '<option value="' + esc(b.id) + '"' + (b.id === selected ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }).join('');
  }
  function refreshBotSelects() {
    botOptions($('arena-a'), $('arena-a').value || 'taktik');
    botOptions($('arena-b'), $('arena-b').value || 'sprint');
    botOptions($('replay-a'), $('replay-a').value || 'taktik');
    botOptions($('replay-b'), $('replay-b').value || 'sprint');
    botOptions($('cmp-bot'), $('cmp-bot').value || 'taktik');
  }
  function crates(size) { return '▦'.repeat(size) + '▢'.repeat(5 - size); }
  function bidHtml(bid, valid, why) {
    if (bid === null || bid === undefined) return '<div class="bigbid pass">PASS</div>';
    return '<div class="bigbid' + (valid ? '' : ' invalid') + '">' + bid + '</div>';
  }
  // Stage for one entry (or the pre-duel / final state when entry is null).
  function stageHtml(log, entry, revealed) {
    var defA = A.findBot(log.botA), defB = A.findBot(log.botB);
    var capA = entry ? entry.capA : 24, capB = entry ? entry.capB : 24;
    var scoreA = entry ? entry.scoreA + (entry.leg === 2 ? log.leg1.scoreA : 0) : 0;
    var scoreB = entry ? entry.scoreB + (entry.leg === 2 ? log.leg1.scoreB : 0) : 0;
    function fighter(side, def, cap, score, bid, valid, why, won, seat) {
      return '<div class="fighter ' + side + (won ? ' won' : '') + '">' +
        '<div class="who"><span class="name">' + esc(def ? def.name : side.toUpperCase()) + '</span>' +
        '<span class="seat">seat ' + seat + (seat === 0 ? ' · tie priority' : '') + '</span></div>' +
        '<div class="tagline">' + esc(def ? def.tagline : '') + '</div>' +
        (entry ? bidHtml(bid, valid, why) : '<div class="bigbid pass">—</div>') +
        '<div class="verdict">' + (entry ? (won ? '★ wins +' + entry.profit : esc(why)) : 'ready') + '</div>' +
        '<div class="bar"><div style="width:' + (cap / 24 * 100) + '%"></div></div>' +
        '<div class="stats"><span>capacity ' + cap + '/24</span><span>score ' + score + '</span></div></div>';
    }
    var seatA = entry ? entry.seatA : 0;
    var middle = entry
      ? '<div class="card ordercard"><div class="ono">LEG ' + entry.leg + ' · ORDER ' + (entry.index + 1) + '/30</div>' +
        '<div class="crates">' + crates(entry.size) + '</div>' +
        '<div class="orderfacts">size <b>' + entry.size + '</b> units · ceiling <b>' + entry.ceiling + '</b><br>' +
        'cost ' + entry.cost + ' (3/unit) · max profit ' + (entry.ceiling - entry.cost) + '</div>' +
        '<div class="why">' + esc(entry.reason) + '</div></div>'
      : '<div class="card ordercard"><div class="ono">SEALED BIDS READY</div>' +
        '<div class="crates">▦▦▦▦▦</div><div class="orderfacts">30 orders · seats swap for leg 2<br>' +
        'seed <b>' + esc(log.seed) + '</b> · hash <b>' + log.hash + '</b></div>' +
        '<div class="why">Press play or step to reveal the first order.</div></div>';
    var banner = '';
    if (revealed >= 60) {
      banner = '<div class="finalbanner">' +
        (log.winner === 'draw'
          ? 'Draw — ' + log.totalA + ' : ' + log.totalB
          : '🏆 ' + esc(log.winner === 'A' ? log.nameA : log.nameB) + ' wins the duel ' + log.totalA + ' : ' + log.totalB) +
        ' &nbsp;·&nbsp; leg 1 ' + log.leg1.scoreA + ':' + log.leg1.scoreB +
        ' · leg 2 ' + log.leg2.scoreA + ':' + log.leg2.scoreB +
        ' &nbsp;·&nbsp; seed ' + esc(log.seed) + ' · hash ' + log.hash + '</div>';
    }
    return banner + '<div class="stage">' +
      fighter('a', defA, capA, scoreA, entry && entry.bidA, entry && entry.validA, entry && entry.whyA, entry && entry.winner === 'A', seatA) +
      middle +
      fighter('b', defB, capB, scoreB, entry && entry.bidB, entry && entry.validB, entry && entry.whyB, entry && entry.winner === 'B', 1 - seatA) +
      '</div>';
  }
  function logHtml(log, currentIdx, revealUpTo) {
    var rows = log.entries.map(function (e, i) {
      if (i >= revealUpTo) return '';
      var w = e.winner === 'A' ? '<span class="wA">' + esc(log.nameA) + ' +' + e.profit + '</span>'
        : e.winner === 'B' ? '<span class="wB">' + esc(log.nameB) + ' +' + e.profit + '</span>' : 'unfilled';
      return '<tr data-i="' + i + '" class="' + (i === currentIdx ? 'cur' : '') + (e.leg === 2 ? ' leg2' : '') + '">' +
        '<td>L' + e.leg + ' #' + (e.index + 1) + '</td><td>' + e.size + 'u</td><td>≤' + e.ceiling + '</td>' +
        '<td>' + (e.bidA === null ? 'pass' : e.bidA) + '</td><td>' + (e.bidB === null ? 'pass' : e.bidB) + '</td>' +
        '<td>' + w + '</td><td>' + e.capA + '/' + e.capB + '</td><td style="text-align:left">' + esc(e.reason) + '</td></tr>';
    }).join('');
    return '<table><tr><th>order</th><th>size</th><th>ceiling</th><th>' + esc(log.nameA) + ' bid</th><th>' +
      esc(log.nameB) + ' bid</th><th>winner</th><th>cap A/B</th><th style="text-align:left">why</th></tr>' + rows + '</table>';
  }

  // Scroll only the log box, never the page (the seed/hash header must stay).
  function scrollLogToCurrent(box) {
    var cur = box.querySelector('tr.cur');
    if (cur) box.scrollTop = Math.max(0, cur.offsetTop - box.offsetTop - 70);
  }

  // ---------- 1 · Arena ----------
  function loadArena() {
    stopPlay();
    state.duel = A.runDuel($('arena-seed').value.trim() || 'arena-7', $('arena-a').value, $('arena-b').value);
    state.arenaIdx = 0;
    renderArena();
  }
  function renderArena() {
    var log = state.duel; if (!log) return;
    setFingerprint(log);
    var entry = state.arenaIdx > 0 ? log.entries[state.arenaIdx - 1] : null;
    $('arena-stage').innerHTML = stageHtml(log, entry, state.arenaIdx);
    $('arena-log').innerHTML = logHtml(log, state.arenaIdx - 1, state.arenaIdx);
    $('arena-progress').textContent = state.arenaIdx + '/60 orders' +
      (state.arenaIdx > 30 ? ' · leg 2 (seats swapped)' : state.arenaIdx > 0 ? ' · leg 1' : '');
    scrollLogToCurrent($('arena-log'));
  }
  function arenaStep(d) {
    state.arenaIdx = Math.max(0, Math.min(60, state.arenaIdx + d));
    if (state.arenaIdx >= 60) stopPlay();
    renderArena();
  }
  function stopPlay() {
    state.playing = false;
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    $('arena-play').textContent = '▶ Play';
  }
  function togglePlay() {
    if (state.playing) { stopPlay(); return; }
    if (state.arenaIdx >= 60) state.arenaIdx = 0;
    state.playing = true;
    $('arena-play').textContent = '⏸ Pause';
    state.timer = setInterval(function () { arenaStep(1); }, Number($('arena-speed').value));
    arenaStep(1);
  }

  // ---------- 2 · Replay ----------
  function loadReplay(log) {
    state.replay = log || A.runDuel($('replay-seed').value.trim() || 'arena-7', $('replay-a').value, $('replay-b').value);
    state.replayIdx = Math.min(state.replayIdx, 59);
    renderReplay();
  }
  function renderReplay() {
    var log = state.replay; if (!log) return;
    setFingerprint(log);
    var entry = log.entries[state.replayIdx];
    $('replay-stage').innerHTML = stageHtml(log, entry, 60);
    $('replay-log').innerHTML = logHtml(log, state.replayIdx, 60);
    $('replay-slider').value = state.replayIdx;
    $('replay-progress').textContent = 'order ' + (state.replayIdx + 1) + '/60 · leg ' + entry.leg +
      ' · final ' + log.totalA + ':' + log.totalB + ' · seed ' + log.seed + ' · hash ' + log.hash;
    scrollLogToCurrent($('replay-log'));
  }
  function openInReplay(seed, idA, idB, idx) {
    $('replay-seed').value = seed;
    if (A.findBot(idA)) $('replay-a').value = idA;
    if (A.findBot(idB)) $('replay-b').value = idB;
    state.replayIdx = idx || 0;
    loadReplay();
    showScreen('replay');
  }

  // ---------- 3 · Leaderboard ----------
  function runBoard() {
    var seed = $('board-seed').value.trim() || 'league-1';
    var result = A.leaderboard(seed);
    setFingerprintText(seed, ('0000000' + A.hashText(result.duels.map(function (d) { return d.hash; }).join('|')).toString(16)).slice(-8));
    var n = result.table.length;
    $('board-note').textContent = n + ' bots · ' + result.duels.length + ' duels (every ordered pair, both seat orders) · 3 pts win / 1 draw';
    $('board-table').innerHTML = '<table class="data"><tr><th>#</th><th>bot</th><th>played</th><th>W</th><th>D</th><th>L</th>' +
      '<th>league points</th><th>avg score</th><th>avg margin</th><th>score for:against</th></tr>' +
      result.table.map(function (r, i) {
        return '<tr' + (i === 0 ? ' class="champion"' : '') + '><td>' + (i === 0 ? '🏆 ' : '') + (i + 1) + '</td><td><b>' + esc(r.name) + '</b></td>' +
          '<td>' + r.played + '</td><td>' + r.wins + '</td><td>' + r.draws + '</td><td>' + r.losses + '</td>' +
          '<td><b>' + r.points + '</b></td><td>' + r.avgScore.toFixed(1) + '</td>' +
          '<td class="' + (r.avgMargin >= 0 ? 'pos' : 'neg') + '">' + (r.avgMargin >= 0 ? '+' : '') + r.avgMargin.toFixed(1) + '</td>' +
          '<td>' + r.scoreFor + ':' + r.scoreAgainst + '</td></tr>';
      }).join('') + '</table>';
    var byPair = {};
    result.duels.forEach(function (d) { byPair[d.botA + '|' + d.botB] = d; });
    var bots = A.allBots();
    $('board-matrix').innerHTML = '<table class="data matrix"><tr><th></th>' +
      bots.map(function (b) { return '<th>' + esc(b.name) + '</th>'; }).join('') + '</tr>' +
      bots.map(function (a) {
        return '<tr><td style="text-align:left"><b>' + esc(a.name) + '</b></td>' + bots.map(function (b) {
          if (a.id === b.id) return '<td class="self">—</td>';
          var d = byPair[a.id + '|' + b.id];
          return '<td data-seed="' + esc(d.seed) + '" data-a="' + a.id + '" data-b="' + b.id + '" title="seed ' + esc(d.seed) + ' · hash ' + d.hash + '">' +
            d.totalA + ':' + d.totalB + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</table>';
    $('board-matrix').querySelectorAll('td[data-seed]').forEach(function (td) {
      td.addEventListener('click', function () { openInReplay(td.dataset.seed, td.dataset.a, td.dataset.b, 0); });
    });
  }

  // ---------- 4 · Version comparison ----------
  function runCompare() {
    var base = A.findBot($('cmp-bot').value);
    var offX = Number($('cmp-x').value) || 0, offY = Number($('cmp-y').value) || 0;
    var defX = A.shiftedBot(base, offX), defY = A.shiftedBot(base, offY);
    var opponents = A.allBots().filter(function (b) { return b.id !== base.id; }).slice(0, 3).map(function (b) { return b.id; });
    var seeds = $('cmp-seeds').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 5);
    if (!seeds.length) seeds = ['cmp-1'];
    var r = A.compareVersions(defX, defY, opponents, seeds);
    setFingerprintText(seeds.join(','), ('0000000' + A.hashText(r.perOpponent.map(function (row) {
      return row.duels.map(function (d) { return d.hashX + d.hashY; }).join('|');
    }).join('|')).toString(16)).slice(-8));
    var diff = r.totalY - r.totalX;
    var verdict = diff > 0 ? 'Version Y (' + esc(defY.name) + ') is better by ' + diff + ' points'
      : diff < 0 ? 'Version X (' + esc(defX.name) + ') is better by ' + (-diff) + ' points'
      : 'Dead heat — both versions score ' + r.totalX;
    $('cmp-out').innerHTML =
      '<div class="finalbanner">' + verdict + ' &nbsp;·&nbsp; X ' + r.totalX + ' pts (' + r.winsX + ' duel wins) vs Y ' +
      r.totalY + ' pts (' + r.winsY + ' duel wins) &nbsp;·&nbsp; same opponents (' +
      opponents.map(function (id) { var b = A.findBot(id); return esc(b ? b.name : id); }).join(', ') +
      ') × same ' + seeds.length + ' seeds</div>' +
      '<div class="card"><h3>Per opponent (totals over ' + seeds.length + ' seeds)</h3>' +
      '<table class="data"><tr><th>opponent</th><th>X score</th><th>opp vs X</th><th>Y score</th><th>opp vs Y</th><th>Y − X</th><th>duel hashes X → Y</th></tr>' +
      r.perOpponent.map(function (row) {
        var opp = A.findBot(row.opponent);
        var d = row.scoreY - row.scoreX;
        return '<tr><td><b>' + esc(opp ? opp.name : row.opponent) + '</b></td><td>' + row.scoreX + '</td><td>' + row.oppVsX + '</td>' +
          '<td>' + row.scoreY + '</td><td>' + row.oppVsY + '</td>' +
          '<td class="' + (d > 0 ? 'pos' : d < 0 ? 'neg' : '') + '">' + (d > 0 ? '+' : '') + d + '</td>' +
          '<td class="small">' + row.duels.map(function (x) { return x.seed + ' ' + x.hashX + '→' + x.hashY; }).join('<br>') + '</td></tr>';
      }).join('') + '</table></div>' +
      '<div class="card"><h3>Orders where the result changed — winner or profit (' + r.changed.length + ' of ' +
      (opponents.length * seeds.length * 60) + ')</h3>' +
      (r.changed.length
        ? '<div class="log" style="max-height:300px"><table><tr><th>opponent</th><th>seed</th><th>order</th><th>size</th><th>ceiling</th><th>X bid → outcome</th><th>Y bid → outcome</th></tr>' +
          r.changed.map(function (c) {
            var opp = A.findBot(c.opponent);
            return '<tr><td>' + esc(opp ? opp.name : c.opponent) + '</td><td>' + esc(c.seed) + '</td><td>L' + c.leg + ' #' + (c.index + 1) + '</td>' +
              '<td>' + c.size + 'u</td><td>≤' + c.ceiling + '</td>' +
              '<td>' + (c.bidX === null ? 'pass' : c.bidX) + ' → ' + c.outX + '</td>' +
              '<td>' + (c.bidY === null ? 'pass' : c.bidY) + ' → ' + c.outY + '</td></tr>';
          }).join('') + '</table></div>'
        : '<p class="small">No order changed — the two versions bid identically on these seeds.</p>') +
      '</div>';
  }

  // ---------- 5 · Developer ----------
  var INTERFACE_TEXT = [
    '// A bot: create(seed, seat) -> { bid(state) }',
    '// state = { orderIndex, ordersLeft, size, ceiling,',
    '//           cost, capacityLeft, seat }',
    '// bid returns an integer, or null to pass.',
    'const MyBot = {',
    "  id: 'mybot', name: 'MyBot', tagline: '…',",
    '  create(seed, seat) {',
    '    return { bid(state) {',
    '      if (state.capacityLeft < state.size) return null;',
    '      const bid = state.cost + 4;      // margin 4',
    '      return bid <= state.ceiling ? bid : null;',
    '    } };',
    '  },',
    '};',
    '// Register it in game/src/arena.js BOTS, or paste the',
    '// bid body into the live box on this page.',
  ].join('\n');
  function addCustomBot() {
    var name = $('dev-name').value.trim() || 'MyBot';
    var id = 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    try {
      var fn = new Function('state', $('dev-code').value);
      // Smoke-test the pasted body before registering it.
      var probe = fn({ orderIndex: 0, ordersLeft: 30, size: 2, ceiling: 20, cost: 6, capacityLeft: 24, seat: 0 });
      if (probe !== null && probe !== undefined && !Number.isInteger(probe)) throw new Error('bid must return an integer or null, got ' + probe);
      A.registerBot({
        id: id, name: name, tagline: 'Your custom bot, registered live from the Developer page.',
        create: function () { return { bid: function (state) { return fn(state); } }; },
      });
      refreshBotSelects();
      $('dev-add-note').textContent = '✓ ' + name + ' registered — it now appears in every bot picker and the leaderboard.';
    } catch (e) {
      $('dev-add-note').textContent = '✗ ' + e.message;
    }
  }
  function currentLog() { return state.replay || state.duel; }
  function exportLog() {
    var log = currentLog();
    if (!log) { $('dev-json-note').textContent = 'Load a duel first.'; return null; }
    var text = JSON.stringify(log, null, 1);
    $('dev-json').value = text;
    $('dev-json-note').textContent = 'Exported seed ' + log.seed + ' · hash ' + log.hash + ' · ' + text.length + ' bytes.';
    return text;
  }
  function importLog() {
    try {
      var log = JSON.parse($('dev-json').value);
      if (log.app !== 'BotArena' || !Array.isArray(log.entries) || log.entries.length !== 60) {
        throw new Error('not a BotArena duel log (needs 60 entries)');
      }
      var recomputed = A.logHash(log);
      state.imported = log;
      state.replayIdx = 0;
      loadReplay(log);
      showScreen('replay');
      $('dev-json-note').textContent = recomputed === log.hash
        ? '✓ Imported and hash verified (' + log.hash + ').'
        : '⚠ Imported, but hash mismatch: file says ' + log.hash + ', recomputed ' + recomputed + '.';
    } catch (e) {
      $('dev-json-note').textContent = '✗ ' + e.message;
    }
  }

  // ---------- wiring ----------
  function showScreen(name) {
    state.screen = name;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.screen === name); });
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('on', s.id === 'screen-' + name); });
    if (name === 'arena') renderArena();
    if (name === 'replay') renderReplay();
  }
  document.querySelectorAll('#tabs button').forEach(function (b) {
    b.addEventListener('click', function () { showScreen(b.dataset.screen); });
  });
  $('arena-load').addEventListener('click', loadArena);
  $('arena-play').addEventListener('click', togglePlay);
  $('arena-step').addEventListener('click', function () { stopPlay(); arenaStep(1); });
  $('arena-back').addEventListener('click', function () { stopPlay(); arenaStep(-1); });
  $('arena-speed').addEventListener('change', function () { if (state.playing) { stopPlay(); togglePlay(); } });
  $('arena-log').addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-i]'); if (!tr) return;
    stopPlay(); state.arenaIdx = Number(tr.dataset.i) + 1; renderArena();
  });
  $('replay-load').addEventListener('click', function () { state.replayIdx = 0; loadReplay(); });
  $('replay-step').addEventListener('click', function () { state.replayIdx = Math.min(59, state.replayIdx + 1); renderReplay(); });
  $('replay-back').addEventListener('click', function () { state.replayIdx = Math.max(0, state.replayIdx - 1); renderReplay(); });
  $('replay-slider').addEventListener('input', function () { state.replayIdx = Number(this.value); renderReplay(); });
  $('replay-log').addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-i]'); if (!tr) return;
    state.replayIdx = Number(tr.dataset.i); renderReplay();
  });
  $('board-run').addEventListener('click', runBoard);
  $('cmp-run').addEventListener('click', runCompare);
  $('dev-add').addEventListener('click', addCustomBot);
  $('dev-export').addEventListener('click', exportLog);
  $('dev-import').addEventListener('click', importLog);
  $('dev-download').addEventListener('click', function () {
    var text = exportLog(); if (!text) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'botarena-' + currentLog().seed + '-' + currentLog().hash + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  document.addEventListener('keydown', function (ev) {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if (state.screen === 'arena') {
      if (ev.key === ' ') { ev.preventDefault(); togglePlay(); }
      if (ev.key === 'ArrowRight') { stopPlay(); arenaStep(1); }
      if (ev.key === 'ArrowLeft') { stopPlay(); arenaStep(-1); }
    } else if (state.screen === 'replay') {
      if (ev.key === 'ArrowRight') { state.replayIdx = Math.min(59, state.replayIdx + 1); renderReplay(); }
      if (ev.key === 'ArrowLeft') { state.replayIdx = Math.max(0, state.replayIdx - 1); renderReplay(); }
    }
  });

  // ---------- boot + screenshot staging ----------
  refreshBotSelects();
  $('dev-interface').textContent = INTERFACE_TEXT;
  loadArena();
  loadReplay();
  runBoard();
  runCompare();
  var shot = new URLSearchParams(location.search).get('shot');
  if (shot === 'live') {
    $('arena-a').value = 'taktik'; $('arena-b').value = 'zufall'; $('arena-seed').value = 'arena-7';
    loadArena(); state.arenaIdx = 9; renderArena(); showScreen('arena');
  } else if (shot === 'replay') {
    $('replay-a').value = 'taktik'; $('replay-b').value = 'zufall'; $('replay-seed').value = 'arena-7';
    state.replayIdx = 38; loadReplay(); showScreen('replay');
  } else if (shot === 'board') {
    runBoard(); showScreen('board');
  } else if (shot === 'compare') {
    runCompare(); showScreen('compare');
  }
})();
