/* BotArena UI — vanilla JS, offline, no network requests. */
(function () {
  'use strict';
  var BA = window.BotArena;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var botLabel = function (id) { var b = BA.BOTS[id]; return b ? b.name + ' v' + b.version : id; };

  function fillBotSelect(el, ids, selected) {
    el.innerHTML = ids.map(function (id) {
      return '<option value="' + id + '"' + (id === selected ? ' selected' : '') + '>' +
        esc(botLabel(id)) + '</option>';
    }).join('');
  }
  var allIds = Object.keys(BA.BOTS);
  fillBotSelect($('botX'), BA.BUILTIN_IDS, 'taktik');
  fillBotSelect($('botY'), BA.BUILTIN_IDS, 'sprint');
  fillBotSelect($('rBotX'), BA.BUILTIN_IDS, 'taktik');
  fillBotSelect($('rBotY'), BA.BUILTIN_IDS, 'sprint');
  fillBotSelect($('cmpX'), allIds, 'taktik');
  fillBotSelect($('cmpY'), allIds, 'taktik-v2');

  /* tabs */
  var tabs = document.querySelectorAll('#tabs button');
  function showTab(name) {
    tabs.forEach(function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    document.querySelectorAll('main section').forEach(function (s) {
      s.classList.toggle('on', s.id === 'tab-' + name);
    });
  }
  tabs.forEach(function (b) { b.addEventListener('click', function () { showTab(b.dataset.tab); }); });

  function setSeedbox(log) {
    $('seedbox').innerHTML = 'seed <b>' + esc(log.seed) + '</b> · log hash <b>' + esc(log.hash) + '</b>';
  }

  /* ---------- duel viewer (shared by Arena + Replay) ---------- */
  function duelViewer(container, log, startStep) {
    var step = Math.max(0, Math.min(log.entries.length, startStep || 0));
    var timer = null;
    function totalsAt(n) {
      // running totals from the two bots' perspective (X = log.botX)
      var tx = 0, ty = 0;
      for (var i = 0; i < n; i++) {
        var e = log.entries[i];
        if (e.winner === log.botX) tx += e.profit;
        else if (e.winner === log.botY) ty += e.profit;
      }
      return { tx: tx, ty: ty };
    }
    function render() {
      var e = step > 0 ? log.entries[step - 1] : null;
      var t = totalsAt(step);
      var capX = BA.START_CAPACITY, capY = BA.START_CAPACITY, wonX = 0, wonY = 0;
      var curLeg = e ? e.leg : 1; // capacity resets each leg
      for (var i = 0; i < step; i++) {
        var en = log.entries[i];
        if (en.winner === log.botX) { wonX++; if (en.leg === curLeg) capX -= en.size; }
        else if (en.winner === log.botY) { wonY++; if (en.leg === curLeg) capY -= en.size; }
      }
      function card(side, botId, score, cap, won, bid, valid, note, seat) {
        var bidHtml = !e ? '<span class="meta">waiting…</span>'
          : bid === null ? 'PASS'
          : 'bid ' + bid + (valid ? '' : ' <span class="invalid">invalid — ' + esc(note) + '</span>');
        return '<div class="botcard ' + side + '"><h2>' + esc(botLabel(botId)) + '</h2>' +
          '<div class="sub">' + esc(BA.BOTS[botId] ? BA.BOTS[botId].blurb : '') + '</div>' +
          '<div class="bigscore">' + score + '</div>' +
          '<div class="meta">points · ' + won + ' orders won' + (e ? ' · seat ' + seat + ' this leg' : '') + '</div>' +
          '<div class="bar"><i style="width:' + (cap / BA.START_CAPACITY * 100) + '%"></i></div>' +
          '<div class="meta">capacity left ' + cap + ' / ' + BA.START_CAPACITY + '</div>' +
          '<div class="bid">' + bidHtml + '</div></div>';
      }
      var seatOfX = e ? (e.seatA === log.botX ? 'A' : 'B') : 'A';
      var bidX = e ? (seatOfX === 'A' ? e.bidA : e.bidB) : null;
      var bidY = e ? (seatOfX === 'A' ? e.bidB : e.bidA) : null;
      var valX = e ? (seatOfX === 'A' ? e.validA : e.validB) : false;
      var valY = e ? (seatOfX === 'A' ? e.validB : e.validA) : false;
      var noteX = e ? (seatOfX === 'A' ? e.noteA : e.noteB) : '';
      var noteY = e ? (seatOfX === 'A' ? e.noteB : e.noteA) : '';
      var orderHtml = e
        ? '<div class="ordercard"><div><div class="k">Leg / order</div><div class="v">' + e.leg + ' · #' + e.orderIndex + ' / 30</div></div>' +
          '<div><div class="k">Size</div><div class="v">' + e.size + ' units</div></div>' +
          '<div><div class="k">Ceiling</div><div class="v">' + e.ceiling + ' pts</div></div>' +
          '<div><div class="k">Cost</div><div class="v">' + e.cost + ' pts</div></div>' +
          '<div class="reason">' + esc(e.reason) + (e.winner ? ' (+' + e.profit + ' pts)' : '') + '</div></div>'
        : '<div class="ordercard"><div class="reason">Press play or step forward. Leg 1: ' + esc(botLabel(log.botX)) +
          ' sits in seat A. Leg 2 replays the identical 30 orders with seats swapped.</div></div>';
      var rows = log.entries.map(function (en, i) {
        var w = en.winner
          ? '<span class="' + (en.winner === log.botX ? 'win-a' : 'win-b') + '">' + esc(botLabel(en.winner)) + '</span>'
          : '<span class="none">unfilled</span>';
        return '<tr class="' + (i === step - 1 ? 'cur' : '') + (en.leg === 2 ? ' leg2' : '') + '">' +
          '<td>L' + en.leg + ' #' + en.orderIndex + '</td><td>' + en.size + '</td><td>' + en.ceiling + '</td>' +
          '<td>' + esc(botLabel(en.seatA)) + ': ' + (en.bidA === null ? 'pass' : en.bidA) + '</td>' +
          '<td>' + esc(botLabel(en.seatB)) + ': ' + (en.bidB === null ? 'pass' : en.bidB) + '</td>' +
          '<td>' + w + '</td><td>' + (en.winner ? '+' + en.profit : '—') + '</td>' +
          '<td>' + en.capacityA + ' / ' + en.capacityB + '</td></tr>';
      }).join('');
      container.innerHTML =
        '<div class="versus">' +
          card('a', log.botX, t.tx, capX, wonX, bidX, valX, noteX, seatOfX) +
          '<div class="vs"><div class="n">' + step + ' / 60</div>orders played<br>' +
            (step === 60 ? '<b style="color:var(--gold)">' + esc(log.result) + '</b>' : 'duel in progress') + '</div>' +
          card('b', log.botY, t.ty, capY, wonY, bidY, valY, noteY, seatOfX === 'A' ? 'B' : 'A') +
        '</div>' + orderHtml +
        '<div class="transport">' +
          '<button class="ghost" data-act="back">◀ Step back</button>' +
          '<button class="act" data-act="play">' + (timer ? 'Pause' : 'Play') + '</button>' +
          '<button class="ghost" data-act="fwd">Step forward ▶</button>' +
          '<button class="ghost" data-act="end">Jump to end</button>' +
          '<div class="progress"><i style="width:' + (step / 60 * 100) + '%"></i></div>' +
          '<span class="note">seed <b>' + esc(log.seed) + '</b> · hash <b>' + esc(log.hash) + '</b></span>' +
        '</div>' +
        '<div class="scroll"><table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th><th>Seat A bid</th>' +
        '<th>Seat B bid</th><th>Winner</th><th>Profit</th><th>Capacity A/B</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
      container.querySelectorAll('[data-act]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var act = btn.dataset.act;
          if (act === 'fwd') step = Math.min(60, step + 1);
          if (act === 'back') step = Math.max(0, step - 1);
          if (act === 'end') step = 60;
          if (act === 'play') {
            if (timer) { clearInterval(timer); timer = null; }
            else {
              if (step >= 60) step = 0;
              timer = setInterval(function () {
                step++;
                if (step >= 60) { clearInterval(timer); timer = null; }
                render();
              }, 650);
            }
          }
          render();
        });
      });
      var cur = container.querySelector('tr.cur');
      if (cur) cur.scrollIntoView({ block: 'nearest' });
    }
    render();
    return { setStep: function (n) { step = Math.max(0, Math.min(60, n)); render(); } };
  }

  /* ---------- Arena ---------- */
  var currentLog = null;
  function runArena(step) {
    currentLog = BA.playDuel($('botX').value, $('botY').value, $('seed').value || 'arena-1');
    setSeedbox(currentLog);
    duelViewer($('duelView'), currentLog, step || 0);
  }
  $('runDuel').addEventListener('click', function () { runArena(0); });

  /* ---------- Replay ---------- */
  function runReplay(step) {
    currentLog = BA.playDuel($('rBotX').value, $('rBotY').value, $('rSeed').value || 'arena-1');
    setSeedbox(currentLog);
    duelViewer($('replayView'), currentLog, step || 0);
  }
  $('loadReplay').addEventListener('click', function () { runReplay(0); });

  /* ---------- Leaderboard ---------- */
  function runLeague() {
    var league = BA.leaderboard();
    var rows = league.rows.map(function (r, i) {
      return '<tr><td>' + (i + 1) + '</td><td><b>' + esc(r.name) + '</b></td><td>' + r.played + '</td>' +
        '<td>' + r.wins + '</td><td>' + r.draws + '</td><td>' + r.losses + '</td>' +
        '<td><b>' + r.points + '</b></td><td>' + r.avgScore + '</td></tr>';
    }).join('');
    $('leagueView').innerHTML =
      '<p><span class="pill">seeds ' + league.seeds.join(', ') + '</span>' +
      '<span class="pill">' + league.duels.length + ' duels</span><span class="pill">win 3 · draw 1</span></p>' +
      '<table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>' +
      '<th>League points</th><th>Avg score / duel</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="note">Every pairing is played in both seat orders on every seed; each duel itself contains both legs.</p>';
  }
  $('runLeague').addEventListener('click', runLeague);

  /* ---------- Version comparison ---------- */
  function runCompare() {
    var cmp = BA.compareVersions($('cmpX').value, $('cmpY').value);
    var mrows = cmp.matches.map(function (m) {
      return '<tr><td>' + esc(botLabel(m.opponent)) + '</td><td>' + esc(m.seed) + '</td>' +
        '<td>' + m.xTotal + '–' + m.oppVsX + '</td><td>' + m.yTotal + '–' + m.oppVsY + '</td>' +
        '<td>' + (m.yTotal - m.xTotal > 0 ? '+' : '') + (m.yTotal - m.xTotal) + '</td></tr>';
    }).join('');
    var crows = cmp.changedOrders.slice(0, 40).map(function (c) {
      return '<tr><td>' + esc(botLabel(c.opponent)) + '</td><td>' + esc(c.seed) + '</td>' +
        '<td>L' + c.leg + ' #' + c.orderIndex + ' (size ' + c.size + ', ceiling ' + c.ceiling + ')</td>' +
        '<td>' + c.xOutcome + ' (+' + c.xProfit + ')</td><td>' + c.yOutcome + ' (+' + c.yProfit + ')</td></tr>';
    }).join('');
    $('compareView').innerHTML =
      '<p><span class="pill">' + esc(botLabel(cmp.botX)) + ' total ' + cmp.totals.xScore + '</span>' +
      '<span class="pill">' + esc(botLabel(cmp.botY)) + ' total ' + cmp.totals.yScore + '</span>' +
      '<span class="pill">match flips X ' + cmp.totals.xWins + ' · Y ' + cmp.totals.yWins + ' · same ' + cmp.totals.draws + '</span>' +
      '<span class="pill">' + cmp.changedOrders.length + ' orders changed</span></p>' +
      '<h3>Matches (compared bot – opponent)</h3>' +
      '<table><thead><tr><th>Opponent</th><th>Seed</th><th>' + esc(botLabel(cmp.botX)) + '</th><th>' +
      esc(botLabel(cmp.botY)) + '</th><th>Δ score</th></tr></thead><tbody>' + mrows + '</tbody></table>' +
      '<h3>Orders where the result changed' + (cmp.changedOrders.length > 40 ? ' (first 40)' : '') + '</h3>' +
      (crows ? '<div class="scroll"><table><thead><tr><th>Opponent</th><th>Seed</th><th>Order</th><th>' +
        esc(botLabel(cmp.botX)) + '</th><th>' + esc(botLabel(cmp.botY)) + '</th></tr></thead><tbody>' + crows + '</tbody></table></div>'
        : '<p class="note">No order changed — the two versions behave identically on these tasks.</p>');
  }
  $('runCompare').addEventListener('click', runCompare);

  /* ---------- Developer: export / import ---------- */
  $('exportLog').addEventListener('click', function () {
    if (!currentLog) runArena(0);
    var text = JSON.stringify(currentLog, null, 2);
    $('logText').value = text;
    var blob = new Blob([text], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-' + currentLog.botX + '-vs-' + currentLog.botY + '-' + currentLog.seed + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
    $('importMsg').textContent = 'Exported duel ' + currentLog.hash + ' (also shown in the box).';
  });
  function importLog(text) {
    try {
      var log = JSON.parse(text);
      if (!log || !Array.isArray(log.entries) || !log.seed) throw new Error('not a BotArena duel log');
      var recomputed = BA.hashLog(log);
      var ok = recomputed === log.hash;
      currentLog = log;
      setSeedbox(log);
      $('importMsg').textContent = ok
        ? 'Imported. Hash verified: ' + log.hash
        : 'Imported, but hash mismatch: file says ' + log.hash + ', recomputed ' + recomputed;
      duelViewer($('importView'), log, 60);
    } catch (err) {
      $('importMsg').textContent = 'Import failed: ' + err.message;
    }
  }
  $('importText').addEventListener('click', function () { importLog($('logText').value); });
  $('importFile').addEventListener('change', function (ev) {
    var f = ev.target.files[0];
    if (!f) return;
    f.text().then(importLog);
  });

  /* ---------- initial state + screenshot/deep-link params ----------
     ?screen=arena|replay|leaderboard|compare|developer&step=12&seed=arena-1&x=taktik&y=sprint */
  var q = new URLSearchParams(location.search);
  if (q.get('seed')) { $('seed').value = q.get('seed'); $('rSeed').value = q.get('seed'); }
  if (q.get('x') && BA.BOTS[q.get('x')]) { $('botX').value = q.get('x'); $('rBotX').value = q.get('x'); }
  if (q.get('y') && BA.BOTS[q.get('y')]) { $('botY').value = q.get('y'); $('rBotY').value = q.get('y'); }
  var step = parseInt(q.get('step') || '0', 10) || 0;
  runArena(step);
  var screen = q.get('screen') || 'arena';
  if (screen === 'replay') runReplay(step);
  if (screen === 'leaderboard') runLeague();
  if (screen === 'compare') runCompare();
  showTab(screen);
})();
