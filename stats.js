/* stats.js - the Stats tab: Podium Stats, Biggest Jump, Crosstable, W-D-L Records and Round Stats. */
"use strict";

/* The first round saved here with all its details (not imported). Stats that need those details count from this round on. Falls back to the current round when there is none. */
function firstFullyRecordedRound() {
  var n = pairingsDocs.filter(function (x) { return !x.source && (x.pairs || []).length; }).map(function (x) { return x.round; });
  return n.length ? Math.min.apply(null, n) : round();
}

/* The "only available from Round N on" text shown where a stat can't be worked out for imported rounds. */
function notAvailableText() { return "This information is only available from Round " + firstFullyRecordedRound() + " on."; }


function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }

/* A comma-separated list of player-profile links for a list of player ids. */
function playerLinks(ids) {
  var out = [];
  ids.forEach(function (id, i) { if (i) out.push(", "); out.push(profileLink(id, knownPlayerName(id) || id)); });
  return out;
}

/* Works out everything the Past Rounds screen shows about one round (games, result counts, jumps, rank changes, who joined or left) and returns it as one object. */
function summarizeRound(doc) {
  var roundNumber = doc.round, pairs = doc.pairs || [];
  var start = doc.start && Object.keys(doc.start).length ? doc.start : (roundNumber === round() ? currentRanks() : null);
  var nextDoc = pairingsDocs.find(function (x) { return x.round === roundNumber + 1 && x.start && Object.keys(x.start).length; });
  var after = null;
  if (nextDoc) after = nextDoc.start;
  else if (doc.nextLadder && doc.nextLadder.length) { after = {}; doc.nextLadder.forEach(function (id, i) { after[id] = i + 1; }); }
  else if (roundNumber === round() - 1) after = currentRanks();
  var rk = function (id, fb) { return start && start[id] != null ? start[id] : (fb || null); };
  var games = pairs.map(function (q, i) {
    var k = readResult(q.result);
    var chRank = rk(gameChallengerId(q), gameChallengerRank(q)), tgRank = rk(gameTargetId(q), gameTargetRank(q));
    return { n: q.pairingNumber || i + 1, challengerOutcome: challengerOutcome(q), challengeGap: chRank && tgRank ? chRank - tgRank : null, whiteId: q.whiteId, whiteName: q.whiteName, whiteRank: rk(q.whiteId, q.whiteRank), blackId: q.blackId, blackName: q.blackName, blackRank: rk(q.blackId, q.blackRank), kind: k.kind, forfeit: k.forfeit, result: q.result, link: q.link };
  });
  var info = { round: roundNumber, doc: doc, games: games, start: start, after: after, imported: !!doc.source };
  info.whiteWins = games.filter(function (g) { return g.kind === "win"; }).length;
  info.blackWins = games.filter(function (g) { return g.kind === "loss"; }).length;
  info.draws = games.filter(function (g) { return g.kind === "draw"; }).length;
  info.noFaultForfeits = games.filter(function (g) { return g.kind === "noFault"; }).length;
  info.pendingResult = games.filter(function (g) { return !g.kind; }).length;
  info.forfeitedGames = games.filter(function (g) { return g.forfeit && (g.kind === "win" || g.kind === "loss"); }).length;
  info.jumps = [];
  games.forEach(function (g) {
    if ((g.kind !== "win" && g.kind !== "loss") || !g.whiteRank || !g.blackRank) return;
    var wr = g.kind === "win" ? g.whiteRank : g.blackRank, lr = g.kind === "win" ? g.blackRank : g.whiteRank;
    if (wr > lr) info.jumps.push({ g: g, gap: wr - lr, winner: g.kind === "win" ? g.whiteName : g.blackName, loser: g.kind === "win" ? g.blackName : g.whiteName, wr: wr, lr: lr });
  });
  info.challengerWins = games.filter(function (g) { return g.challengerOutcome === "win"; }).length;
  info.challengeGaps = games.filter(function (g) { return g.challengeGap != null; }).map(function (g) { return g.challengeGap; });
  info.rankChanges = [];
  if (start && after) Object.keys(start).forEach(function (id) { if (after[id] != null) info.rankChanges.push({ id: id, delta: start[id] - after[id], from: start[id], to: after[id] }); });
  var prevDoc = pairingsDocs.find(function (x) { return x.round === roundNumber - 1 && x.start && Object.keys(x.start).length; });
  var prev = prevDoc ? prevDoc.start : null;
  info.isFirstLoadedRound = !pairingsDocs.some(function (x) { return x.round < roundNumber && x.start && Object.keys(x.start).length; });
  info.joined = start && prev ? Object.keys(start).filter(function (id) { return prev[id] == null; }) : null;
  info.left = start && prev ? Object.keys(prev).filter(function (id) { return start[id] == null; }) : null;
  info.playerCount = start ? Object.keys(start).length : null;
  info.byes = doc.source ? null : (doc.byes || []);
  var chs = doc.source ? null : (roundNumber === round() ? Array.from(currentChallengers(challengeState())) : (doc.challengers || null));
  info.challengers = chs;
  return info;
}

/* Flattens nested lists of page elements into one list, dropping empty values. */
function flattenChildren(v) { return Array.isArray(v) ? v.reduce(function (o, x) { return o.concat(flattenChildren(x)); }, []) : (v == null ? [] : [v]); }

/* One "label: value" line in a round's stats. A missing value shows the not-available text. */
function statLine(label, val) {
  return h("div", { class: "stat-line" }, h("span", { class: "stat-label", text: label }), val == null ? h("span", { class: "stat-value muted", text: notAvailableText() }) : h("span", { class: "stat-value" }, flattenChildren(val)));
}

/* A rank-movement stat line. Shows "Available once the round is finished" for the current round. */
function rankMovementLine(info, label, pick) {
  if (!info.start || !info.after) return statLine(label, info.round === round() ? h("span", { class: "muted", text: "Available once the round is finished." }) : null);
  return statLine(label, pick());
}

/* The stats block for one round: Results, Movement and Participation. */
function roundStatsView(info) {
  var decided = info.whiteWins + info.blackWins + info.draws, n = info.games.length;
  var roundNumber = info.round, cur = roundNumber === round();
  var res = [
    statLine("Results", plural(info.whiteWins, "White win") + ", " + plural(info.blackWins, "Black win") + ", " + plural(info.draws, "draw") + (info.noFaultForfeits ? ", " + plural(info.noFaultForfeits, "no-fault forfeit") : "") + (info.pendingResult ? ", " + info.pendingResult + " pending" : "")),
    statLine("Forfeits", String(info.forfeitedGames)),
    statLine("Challenger win rate", decided ? percentText(info.challengerWins, decided) : "n/a"),
    info.jumps.length ? (function () {
      var top = Math.max.apply(null, info.jumps.map(function (u) { return u.gap; }));
      return statLine("Biggest Jump", info.jumps.filter(function (u) { return u.gap === top; }).map(function (u) { return h("div", { text: u.winner + " (#" + u.wr + ") beat " + u.loser + " (#" + u.lr + "), " + plural(u.gap, "rank") }); }));
    })() : null,
    statLine("Challenge rank gap (ranks above)", info.challengeGaps.length ? "Average " + (info.challengeGaps.reduce(function (a, b) { return a + b; }, 0) / info.challengeGaps.length).toFixed(1) + ", largest " + Math.max.apply(null, info.challengeGaps) : null)
  ].filter(Boolean);
  var mv = [
    rankMovementLine(info, "Biggest climb", function () {
      var up = info.rankChanges.filter(function (c) { return c.delta > 0; }), top = up.length ? Math.max.apply(null, up.map(function (c) { return c.delta; })) : 0;
      if (!top) return "No one moved up.";
      return up.filter(function (c) { return c.delta === top; }).map(function (c) { return h("div", {}, profileLink(c.id, knownPlayerName(c.id) || c.id), ", up " + plural(c.delta, "rank") + " (#" + c.from + " to #" + c.to + ")"); });
    }),
    rankMovementLine(info, "Number one", function () {
      var b = Object.keys(info.start).find(function (id) { return info.start[id] === 1; }), a = Object.keys(info.after).find(function (id) { return info.after[id] === 1; });
      if (!a || !b) return "Unknown";
      return a === b ? [profileLink(a, knownPlayerName(a) || a), " held #1."] : [profileLink(a, knownPlayerName(a) || a), " took #1 from ", profileLink(b, knownPlayerName(b) || b), "."];
    }),
    rankMovementLine(info, "Moved into the top 3", function () {
      var ids = Object.keys(info.after).filter(function (id) { return info.after[id] <= 3 && info.start[id] != null && info.start[id] > 3; });
      return ids.length ? playerLinks(ids) : "No one.";
    }),
    rankMovementLine(info, "Moved out of the top 3", function () {
      var ids = Object.keys(info.start).filter(function (id) { return info.start[id] <= 3 && info.after[id] != null && info.after[id] > 3; });
      return ids.length ? playerLinks(ids) : "No one.";
    })
  ];
  var part = [
    statLine("Players on the ladder", info.playerCount != null ? String(info.playerCount) : null),
    statLine("Games played", String(n)),
    statLine("Challenges issued", info.challengers ? (function () {
      var played = new Set(); info.games.forEach(function (g) { played.add(g.whiteId); played.add(g.blackId); });
      var got = info.challengers.filter(function (id) { return played.has(id); }), none = info.challengers.filter(function (id) { return !played.has(id); });
      return [plural(info.challengers.length, "player") + " issued challenges. " + got.length + " got a game.", none.length ? [" Without a game: ", playerLinks(none), "."] : null];
    })() : (info.imported ? null : h("span", { class: "muted", text: "Not recorded for this round." }))),
    info.joined ? statLine("Joined the ladder", info.joined.length ? playerLinks(info.joined) : "No one.") : statLine("Joined the ladder", info.isFirstLoadedRound ? "This is the first round loaded, so there is nothing to compare." : null),
    info.left ? statLine("Left the ladder", info.left.length ? playerLinks(info.left) : "No one.") : statLine("Left the ladder", info.isFirstLoadedRound ? "This is the first round loaded, so there is nothing to compare." : null)
  ];
  var grp = function (t, kids) { return h("div", { class: "rgroup" }, h("h4", { text: t }), kids); };
  return h("div", { class: "round-stats" }, grp("Results", res), grp("Movement", mv), grp("Participation", part));
}

/* The Round Records block: the most pairings, wins, draws, jumps and so on across all finished rounds. */
function roundRecordsView(infos) {
  var done = infos.filter(function (i) { return i.round < round(); });
  var rows = [];
  var recordedHere = done.filter(function (i) { return !i.imported; });
  var maxBy = function (label, fn, pool, unit) {
    var best = 0, rs = [];
    (pool || done).forEach(function (i) { var v = fn(i); if (v == null) return; if (v > best) { best = v; rs = [i.round]; } else if (v === best && v > 0) rs.push(i.round); });
    rows.push({ label: label, v: best > 0 ? plural(best, unit[0], unit[1]) : null, rounds: rs, none: !best, recordedHere: pool === recordedHere });
  };
  maxBy("Most pairings", function (i) { return i.games.length; }, null, ["pairing"]);
  maxBy("Most players on the ladder", function (i) { return i.playerCount; }, null, ["player"]);
  maxBy("Most White wins", function (i) { return i.whiteWins; }, null, ["win"]);
  maxBy("Most Black wins", function (i) { return i.blackWins; }, null, ["win"]);
  maxBy("Most draws", function (i) { return i.draws; }, null, ["draw"]);
  maxBy("Most jumps", function (i) { return i.jumps.length; }, null, ["jump"]);
  maxBy("Most players issuing challenges", function (i) { return i.challengers ? i.challengers.length : null; }, recordedHere, ["player"]);
  var detail = function (label, fn) {
    var best = 0, ents = [];
    done.forEach(function (i) { fn(i).forEach(function (e) { if (e.v > best) { best = e.v; ents = [{ round: i.round, t: e.t }]; } else if (e.v === best && best > 0) ents.push({ round: i.round, t: e.t }); }); });
    rows.push({ label: label, ents: ents, best: best });
  };
  detail("Biggest Jump", function (i) { return i.jumps.map(function (u) { return { v: u.gap, t: u.winner + " (#" + u.wr + ") beat " + u.loser + " (#" + u.lr + "), " + plural(u.gap, "rank") }; }); });
  return h("div", { class: "round-stats" }, rows.map(function (r) {
    if (r.ents) return statLine(r.label, r.ents.length ? r.ents.map(function (e) { return h("div", {}, roundLink(e.round), ": " + e.t); }) : "None yet.");
    if (r.none && r.recordedHere && !recordedHere.length) return statLine(r.label, null);
    if (r.none) return statLine(r.label, "None yet.");
    var links = []; r.rounds.forEach(function (roundNumber, k) { if (k) links.push(", "); links.push(roundLink(roundNumber)); });
    return statLine(r.label, [r.v + " in ", links, r.recordedHere ? " (counted from Round " + firstFullyRecordedRound() + " on)" : ""]);
  }));
}

/* ---------- stats ---------- */
/* A list of round numbers as short ranges: [3,4,5,9] becomes "3-5, 9". */
function roundRangesText(rs) {
  var out = [], i = 0;
  while (i < rs.length) {
    var j = i;
    while (j + 1 < rs.length && rs[j + 1] === rs[j] + 1) j++;
    out.push(j > i ? rs[i] + "-" + rs[j] : String(rs[i]));
    i = j + 1;
  }
  return out.join(", ");
}

/* The text after a player's name in the stats lists: " (you)" for the playing-as player and " (off ladder)" for players who have left. */
function statNameSuffix(e) { return (e.id === playingAsId ? " (you)" : "") + (e.onLadder ? "" : " (off ladder)"); }

/* The Biggest Jump tab: every player's biggest climb, largest first, with the overall largest highlighted. */
function biggestJumpView() {
  var rows = biggestJumps().filter(statsPlayerShown);
  if (!rows.length) return h("section", { class: "panel empty" }, h("h2", { text: "Biggest Jump" }), h("p", { class: "muted", text: "No rank changes between rounds have been loaded yet." }));
  var largestJumpDistance = rows[0].jumpDistance;
  return h("section", { class: "panel" },
    h("h2", { text: "Biggest Jump" }),
    h("p", { class: "small muted", text: "Each player's largest climb between the ladders at the start of two consecutive rounds. The biggest jump overall is highlighted." }),
    h("div", { class: "stat-list" }, rows.map(function (e) {
      return h("div", { class: "stat-row jump" + (e.id === playingAsId ? " mine" : ""), style: "background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:9px 12px;grid-template-columns:minmax(0,1fr) auto" },
        h("span", { class: "stat-name" }, profileLink(e.id, e.name), statNameSuffix(e)),
        h("span", { class: "num" + (e.jumpDistance === largestJumpDistance ? " top" : ""), text: e.jumpDistance + (e.jumpDistance === 1 ? " rank" : " ranks") + ", Round " + e.fromRound + "-" + (e.fromRound + 1) + " (#" + e.fromRank + " to #" + e.toRank + ")" }));
    })));
}

/* The longest streaks of consecutive rounds at #1, #2 and #3, and at any podium place ("any"), from podiumTotals rows: [{ place, length, runs: [{ id, name, rounds }] }], one entry per place.
   Where several players (or one player twice) share the longest streak, every run is listed. length is 0 when nobody has held that place yet.
   runnersUp are the players (not already in runs) with the next longest streak, of runnersUpLength rounds. */
function longestPodiumStreaks(rows) {
  return [1, 2, 3, "any"].map(function (place) {
    var players = rows.map(function (e) {
      var rs = place === "any" ? [].concat(e.roundsOnPodium[1], e.roundsOnPodium[2], e.roundsOnPodium[3]).sort(function (a, b) { return a - b; }) : e.roundsOnPodium[place];
      var best = 0, runs = [], i = 0;
      while (i < rs.length) {
        var j = i; while (j + 1 < rs.length && rs[j + 1] === rs[j] + 1) j++;
        var len = j - i + 1;
        if (len > best) { best = len; runs = []; }
        if (len === best) runs.push(rs.slice(i, j + 1));
        i = j + 1;
      }
      return { id: e.id, name: e.name, length: best, rounds: runs };
    }).filter(function (p) { return p.length > 0; });
    var top = Math.max.apply(null, [0].concat(players.map(function (p) { return p.length; })));
    var others = players.filter(function (p) { return p.length < top; });
    var second = Math.max.apply(null, [0].concat(others.map(function (p) { return p.length; })));
    var flat = function (list) { var out = []; list.forEach(function (p) { p.rounds.forEach(function (r) { out.push({ id: p.id, name: p.name, rounds: r }); }); }); return out; };
    return { place: place, length: top, runs: flat(players.filter(function (p) { return p.length === top; })),
      runnersUpLength: second, runnersUp: flat(others.filter(function (p) { return p.length === second; })) };
  });
}

/* The Podium Stats tab: a table of rounds at #1, #2 and #3 per player, the highest value in each column highlighted;
   tapping a player lists which rounds. */
function podiumStatsView() {
  var rows = podiumTotals().filter(statsPlayerShown);
  if (!rows.length) return h("section", { class: "panel empty" }, h("h2", { text: "Podium Stats" }), h("p", { class: "muted", text: "No rounds have been loaded yet. Stats appear once past rounds are imported or recorded." }));
  var highestInColumn = [0, 0, 0, 0];
  rows.forEach(function (e) { e.roundsOnPodiumCounts.concat([e.total]).forEach(function (v, i) { if (v > highestInColumn[i]) highestInColumn[i] = v; }); });
  var countCell = function (v, i) { return h("span", { class: "num" + (v > 0 && v === highestInColumn[i] ? " top" : ""), text: String(v) }); };
  var streaks = longestPodiumStreaks(rows);
  return h("section", { class: "panel" },
    h("h2", { text: "Podium Stats" }),
    h("div", { class: "round-stats" }, h("div", { class: "rgroup" }, h("h4", { text: "Longest Streaks" }), streaks.map(function (st) {
      var line = function (r, len, cls) { return h("div", { class: cls }, profileLink(r.id, r.name), ": " + plural(len, "round") + " (" + (len === 1 ? "round " : "rounds ") + roundRangesText(r.rounds) + ")"); };
      return statLine(st.place === "any" ? "Any Podium Rank" : "At #" + st.place, st.length ? st.runs.map(function (r) { return line(r, st.length, ""); })
        .concat(st.runnersUp.map(function (r) { return line(r, st.runnersUpLength, "muted small"); })) : "None yet.");
    }))),
    h("p", { class: "small muted", text: "Rounds spent at #1, #2 and #3, counted from the ladder at the start of each round, including the current one. Round 1 is not counted. Includes players no longer on the ladder. Highest totals in each column are highlighted. Tap a player to see which rounds." }),
    h("div", { class: "stat-head" }, h("span", { text: "Player" }), h("span", { text: "#1" }), h("span", { text: "#2" }), h("span", { text: "#3" }), h("span", { text: "Total" })),
    h("div", { class: "stat-list" }, rows.map(function (e) {
      return h("details", { class: e.id === playingAsId ? "mine" : "" },
        h("summary", {}, h("div", { class: "stat-row" },
          h("span", { class: "stat-name" }, profileLink(e.id, e.name), statNameSuffix(e)),
          countCell(e.roundsOnPodiumCounts[0], 0), countCell(e.roundsOnPodiumCounts[1], 1), countCell(e.roundsOnPodiumCounts[2], 2), countCell(e.total, 3))),
        h("div", { class: "stat-body" }, [1, 2, 3].map(function (k) {
          var rs = e.roundsOnPodium[k];
          return h("div", {}, h("b", { text: "#" + k + ": " }), rs.length ? "round" + (rs.length === 1 ? " " : "s ") + roundRangesText(rs) : h("span", { class: "muted", text: "none" }));
        })));
    })));
}

/* ---------- Include Former Players ---------- */
/* True when a stats row ({ onLadder }) should show: players on the ladder always, and players who have left only while the toggle is on. */
function statsPlayerShown(e) { return includeFormerPlayers || e.onLadder; }

/* The "Include Former Players" checkbox on the right of the Stats subtabs. On the Crosstable it is shown switched off and disabled,
   and tapping it explains that the Crosstable only ever shows players currently on the ladder. */
function formerPlayersToggle(locked) {
  return h("label", { class: "former-toggle" + (locked ? " locked" : ""), onclick: locked ? function (e) { e.preventDefault(); toast("The Crosstable only shows players currently on the ladder."); } : null },
    h("input", { type: "checkbox", checked: locked ? false : includeFormerPlayers, disabled: locked, onchange: locked ? null : function (e) { includeFormerPlayers = e.target.checked; render(); } }),
    "Include Former Players");
}

/* ---------- Crosstable ---------- */
/* One saved pairing as a Crosstable game: { round, whiteId, blackId, whiteName, blackName, whiteRank, blackRank, kind, forfeit, result, link }.
   The ranks are where each player stood at the start of that round (null when unknown). */
function crosstableGame(doc, g) {
  var k = readResult(g.result), start = doc.start || {};
  return { round: doc.round, whiteId: g.whiteId, blackId: g.blackId, whiteName: g.whiteName, blackName: g.blackName,
    whiteRank: start[g.whiteId] != null ? start[g.whiteId] : (g.whiteRank || null), blackRank: start[g.blackId] != null ? start[g.blackId] : (g.blackRank || null),
    kind: k.kind, forfeit: k.forfeit, result: g.result, link: g.link || "" };
}

/* Every finished-round game between two players, oldest round first, as { round, whiteId, blackId, whiteName, blackName, kind, forfeit, result, link }. */
function gamesBetween(idA, idB) {
  var out = [];
  pairingsDocs.slice().sort(function (a, b) { return a.round - b.round; }).forEach(function (doc) {
    if (doc.round >= round()) return;
    (doc.pairs || []).forEach(function (g) {
      if (!((g.whiteId === idA && g.blackId === idB) || (g.whiteId === idB && g.blackId === idA))) return;
      out.push(crosstableGame(doc, g));
    });
  });
  return out;
}

/* Every finished-round game a player has had against anyone on the ladder, oldest round first, in the same form as gamesBetween. */
function gamesAgainstLadder(id) {
  var onLadder = {}; players().forEach(function (p) { onLadder[p.id] = true; });
  var out = [];
  pairingsDocs.slice().sort(function (a, b) { return a.round - b.round; }).forEach(function (doc) {
    if (doc.round >= round()) return;
    (doc.pairs || []).forEach(function (g) {
      if (!((g.whiteId === id && onLadder[g.blackId]) || (g.blackId === id && onLadder[g.whiteId]))) return;
      out.push(crosstableGame(doc, g));
    });
  });
  return out;
}

/* Crosstable data for the players on the ladder, in rank order: { players, points, played }, where points[a][b] is the score a has made against b
   (1 for a win, forfeit wins included, and 0.5 for a draw) and played[a][b] is how many games they have had. */
function crosstableTotals() {
  var list = players(), points = {}, played = {};
  list.forEach(function (p) { points[p.id] = {}; played[p.id] = {}; });
  pairingsDocs.forEach(function (doc) {
    if (doc.round >= round()) return;
    (doc.pairs || []).forEach(function (g) {
      if (!points[g.whiteId] || !points[g.blackId]) return;
      var k = readResult(g.result).kind;
      played[g.whiteId][g.blackId] = (played[g.whiteId][g.blackId] || 0) + 1;
      played[g.blackId][g.whiteId] = (played[g.blackId][g.whiteId] || 0) + 1;
      var add = function (a, b, n) { points[a][b] = (points[a][b] || 0) + n; };
      if (k === "win") add(g.whiteId, g.blackId, 1);
      if (k === "loss") add(g.blackId, g.whiteId, 1);
      if (k === "draw") { add(g.whiteId, g.blackId, 0.5); add(g.blackId, g.whiteId, 0.5); }
    });
  });
  return { players: list, points: points, played: played };
}

/* One game in the list under the Crosstable, as a table row: round, White (name, rank at that round, colour) vs Black, the result and the Lichess link.
   Names line up on either side of the "vs". forId is the player whose score the list is about: their wins get a green box, their draws an amber
   box and their forfeit wins a green outline. */
function crosstableGameLine(g, forId) {
  var mine = g.kind === "draw" ? "xg-draw" : ((g.kind === "win" && g.whiteId === forId) || (g.kind === "loss" && g.blackId === forId)) ? (g.forfeit ? "xg-forfeit" : "xg-win") : "";
  var side = function (id, name, rank, colour, cls) { return h("td", { class: cls }, profileLink(id, name), rank ? " #" + rank : "", " (" + colour + ")"); };
  return h("tr", { class: mine }, h("td", {}, roundLink(g.round)),
    side(g.whiteId, g.whiteName, g.whiteRank, "White", "xg-white"), h("td", { class: "xg-vs", text: "vs" }), side(g.blackId, g.blackName, g.blackRank, "Black", "xg-black"),
    h("td", { class: "xg-result", text: g.kind ? (normalizeResult(g.result) || g.result) : "no result yet" }),
    h("td", {}, !g.forfeit && /^https:\/\//i.test(g.link) ? h("a", { href: g.link, target: "_blank", rel: "noopener" }, "Game") : null));
}

/* The Crosstable subtab: the points each player on the ladder has scored against each other player. Tapping a cell lists their games. */
function crosstableView() {
  var data = crosstableTotals(), list = data.players;
  if (list.length < 2) return h("section", { class: "panel empty" }, h("h2", { text: "Crosstable - Active Players" }), h("p", { class: "muted", text: "The crosstable appears once the ladder has players." }));
  var pair = crosstablePair && data.points[crosstablePair[0]] && (crosstablePair[1] === "total" || data.points[crosstablePair[1]]) ? crosstablePair : null;
  var head = h("tr", {}, h("th", { class: "xname", text: "Points against" }), list.map(function (p, i) { return h("th", { class: "xhead", title: p.name, text: "#" + (i + 1) }); }), h("th", { class: "xtotal", text: "Total" }));
  var rows = list.map(function (row, i) {
    var total = 0, played = 0;
    var cells = list.map(function (col, j) {
      if (i === j) return h("td", { class: "xdiag" });
      var w = data.points[row.id][col.id] || 0, n = data.played[row.id][col.id] || 0; total += w; played += n;
      if (!n) return h("td", {});
      var on = pair && pair[0] === row.id && pair[1] === col.id;
      return h("td", {}, h("button", { class: "xcell" + (w ? " has" : ""), "aria-pressed": String(!!on), title: row.name + " vs " + col.name + ": " + plural(n, "game"),
        onclick: function () { crosstablePair = on ? null : [row.id, col.id]; render(); } }, String(w)));
    });
    return h("tr", { class: row.id === playingAsId ? "mine" : "" }, h("th", { class: "xname" }, "#" + (i + 1) + " ", profileLink(row.id, row.name)), cells, h("td", { class: "xtotal num" }, played ? h("button", { class: "xcell has", "aria-pressed": String(!!(pair && pair[0] === row.id && pair[1] === "total")), title: row.name + ": all games against active players",
      onclick: function () { crosstablePair = pair && pair[0] === row.id && pair[1] === "total" ? null : [row.id, "total"]; render(); } }, String(total)) : String(total)));
  });
  var games = pair ? (pair[1] === "total" ? gamesAgainstLadder(pair[0]) : gamesBetween(pair[0], pair[1])) : null;
  return h("section", { class: "panel" },
    h("h2", { text: "Crosstable - Active Players" }),
    h("p", { class: "small muted", text: "Only players currently on the ladder are shown here, whatever the Include Former Players setting on the other Stats subtabs." }),
    h("p", { class: "small muted", text: "Each cell is the points the player on the left has scored against the player across the top, among players on the ladder now: 1 for a win (forfeits included) and 0.5 for a draw. Tap a cell, or a Total, to see the games." }),
    h("div", { class: "crosstable-wrap" }, h("table", { class: "crosstable" }, h("thead", {}, head), h("tbody", {}, rows))),
    games ? h("div", { class: "crosstable-games" }, h("h3", { text: pair[1] === "total" ? knownPlayerName(pair[0]) + ": all games against active players" : knownPlayerName(pair[0]) + " and " + knownPlayerName(pair[1]) }),
      h("div", { class: "crosstable-wrap" }, h("table", { class: "xgames" }, h("tbody", {}, games.map(function (g) { return crosstableGameLine(g, pair[0]); })))),
      h("p", { class: "small muted", text: "Games that added to " + knownPlayerName(pair[0]) + "'s score are highlighted: green for a win, amber for a draw, a green outline for a win by forfeit." })) : null);
}

/* ---------- Records ---------- */
/* Records data: one row per player with at least one decided game, as { id, name, onLadder, summary } (summary from profileRecordSummary), most wins first. */
function playerRecords() {
  var onLadder = {}; players().forEach(function (p) { onLadder[p.id] = true; });
  return knownPlayers().map(function (k) { return { id: k.id, name: k.name, onLadder: !!onLadder[k.id], summary: profileRecordSummary(gamesOfPlayer(k.id).filter(function (g) { return g.round < round(); })) }; })
    .filter(function (e) { return e.summary.decided > 0; })
    .sort(function (a, b) { return b.summary.total.w - a.summary.total.w || b.summary.total.w / b.summary.decided - a.summary.total.w / a.summary.decided || a.name.localeCompare(b.name); });
}

/* "3-1-2" style text for a { w, d, l } record. */
function recordText(r) { return r.w + "-" + r.d + "-" + r.l; }

/* The Records subtab (finished rounds only): wins, draws, losses and win rate per player; tapping a player shows the split by colour, streaks and favourite opponents. */
function recordsView() {
  var rows = playerRecords().filter(statsPlayerShown);
  if (!rows.length) return h("section", { class: "panel empty" }, h("h2", { text: "W-D-L Records" }), h("p", { class: "muted", text: "No finished games have been loaded yet." }));
  var best = [0, 0, 0, 0];
  var cols = function (e) { var t = e.summary.total; return [t.w, t.d, t.l, t.w / e.summary.decided]; };
  rows.forEach(function (e) { cols(e).forEach(function (v, i) { if (i !== 2 && v > best[i]) best[i] = v; }); });
  var bestStreakOverall = Math.max.apply(null, rows.map(function (e) { return e.summary.bestStreak; }));
  var cell = function (v, i, text) { return h("span", { class: "num" + (v > 0 && v === best[i] ? " top" : ""), text: text }); };
  return h("section", { class: "panel" },
    h("h2", { text: "W-D-L Records" }),
    h("p", { class: "small muted", text: "Wins, draws and losses from every finished game, including players no longer on the ladder. Forfeits count. Longest Win Streak is the most wins in a row. Tap a player for their record as challenger and challenged, the rounds of their longest win streak and most-played opponents." }),
    h("div", { class: "stat-head records" }, h("span", { text: "Player" }), h("span", { text: "W" }), h("span", { text: "D" }), h("span", { text: "L" }), h("span", { text: "Win %" }), h("span", { text: "Longest Win Streak" })),
    h("div", { class: "stat-list" }, rows.map(function (e) {
      var s = e.summary, c = cols(e), rate = function (r) { return percentText(r.w, r.w + r.d + r.l); };
      var opp = function (o, what) { return o ? h("div", {}, h("b", { text: what + ": " }), profileLink(o.id, o.name || knownPlayerName(o.id) || o.id), " (" + o.n + (o.n === 1 ? " game" : " games") + ")") : null; };
      return h("details", { class: e.id === playingAsId ? "mine" : "" },
        h("summary", {}, h("div", { class: "stat-row records" },
          h("span", { class: "stat-name" }, profileLink(e.id, e.name), statNameSuffix(e)),
          cell(c[0], 0, String(c[0])), cell(c[1], 1, String(c[1])), cell(c[2], 2, String(c[2])), cell(c[3], 3, percentText(s.total.w, s.decided)),
          h("span", { class: "num" + (s.bestStreak > 0 && s.bestStreak === bestStreakOverall ? " top" : ""), text: String(s.bestStreak) }))),
        h("div", { class: "stat-body" },
          h("div", {}, h("b", { text: "Games: " }), String(s.decided)),
          h("div", {}, h("b", { text: "As White: " }), recordText(s.asWhite) + ", win rate " + rate(s.asWhite)),
          h("div", {}, h("b", { text: "As Black: " }), recordText(s.asBlack) + ", win rate " + rate(s.asBlack)),
          s.bestStreak ? h("div", {}, h("b", { text: "Longest win streak: " }), plural(s.bestStreak, "game") + " (" + s.bestStreakRuns.map(function (r) { return (r.length === 1 ? "round " : "rounds ") + roundRangesText(r); }).join(" and ") + ")") : null,
          opp(s.mostPlayed, "Most played"), opp(s.mostBeaten, "Most beaten")));
    })));
}

/* ---------- Round Stats ---------- */
/* Every finished round summarized, newest first. The current round is left out until the next round has started. */
function pastRoundSummaries() {
  return pairingsDocs.filter(function (x) { return (x.pairs || []).length && x.round < round(); }).sort(function (a, b) { return b.round - a.round; }).map(summarizeRound);
}

/* The link for the Round Stats subtab: #stats-rounds for all rounds, #stats-round-N for one. */
function statsRoundsHash(R) { return R == null ? "#stats-rounds" : "#stats-round-" + R; }

/* A link to one round's stats (or the overall Round Records when R is null) on the Stats tab. */
function statsRoundLink(R, label) {
  return h("a", { class: "name-link", href: (PAGE === "all" || PAGE === "index" ? "" : PAGE_FILE.index) + statsRoundsHash(R), onclick: function (e) { e.preventDefault(); openStatsRound(R); } }, label);
}

/* Opens the Stats tab on Round Stats, showing one round (or all rounds when R is null). */
function openStatsRound(R) {
  profileId = null; profileDraft = null; currentTab = "stats"; subtabNow.stats = "rounds"; statsRoundPick = R;
  try { location.hash = statsRoundsHash(R).slice(1); } catch (e) {}
  render();
  try { window.scrollTo(0, 0); } catch (e) {}
}

/* The Round Stats subtab: a drop-down of All Rounds or one round, then that round's stats (with a link to its games) or the Round Records. */
function roundStatsTabView() {
  var infos = pastRoundSummaries();
  if (!infos.length) return h("section", { class: "panel empty" }, h("h2", { text: "Round Stats" }), h("p", { class: "muted", text: "No rounds have been loaded yet." }));
  var info = infos.find(function (i) { return i.round === statsRoundPick; }) || null;
  var menu = h("label", { class: "field" }, "Show",
    h("select", { class: "compact-select", onchange: function (e) { statsRoundPick = e.target.value === "all" ? null : Number(e.target.value); pickSubtab("stats", "rounds", statsRoundsHash(statsRoundPick)); } },
      h("option", { value: "all", selected: !info, text: "All Rounds" }),
      infos.map(function (i) { return h("option", { value: String(i.round), selected: !!info && info.round === i.round, text: "Round " + i.round }); })));
  return h("section", { class: "panel" },
    h("h2", { text: "Round Stats" }), menu,
    info ? [h("p", { class: "small" }, h("a", { class: "name-link", href: roundHref(info.round), onclick: function (e) { e.preventDefault(); openRound(info.round); } }, "View Round " + info.round + " games in Past Rounds")), roundStatsView(info)]
      : [h("p", { class: "small muted", text: "The most pairings, wins, draws, jumps and so on across all finished rounds." }), roundRecordsView(infos)]);
}

/* The Stats tab's subtabs, and their links: #stats (opens Podium Stats), #stats-podium, #stats-jump, #stats-crosstable, #stats-wdl-records, #stats-rounds and #stats-round-N. */
var STATS_SUBTABS = [["podium", "Podium Stats"], ["jump", "Biggest Jump"], ["crosstable", "Crosstable"], ["wdl-records", "W-D-L Records"], ["rounds", "Round Stats"]];
function statsSubtabHash(key) { return key === "rounds" ? statsRoundsHash(statsRoundPick) : "#stats-" + key; }

/* The Stats tab: a row of subtabs over the Podium Stats or Biggest Jump view. */
function statsTabView() {
  var cur = currentSubtab("stats", STATS_SUBTABS);
  var views = { podium: podiumStatsView, jump: biggestJumpView, crosstable: crosstableView, "wdl-records": recordsView, rounds: roundStatsTabView };
  var filtered = cur === "podium" || cur === "jump" || cur === "wdl-records";
  return [h("div", { class: "subtab-row" }, subtabControl("stats", STATS_SUBTABS, cur, statsSubtabHash, "Stats"), filtered || cur === "crosstable" ? formerPlayersToggle(cur === "crosstable") : null), views[cur]()];
}

/* Reads #stats, #stats-podium, #stats-jump from the page address (index.html and the artifact). */
function statsTargetFromHash(hash) {
  if (PAGE !== "all" && PAGE !== "index") return null;
  var m = /^#stats(?:-(podium|jump|crosstable|wdl-records|rounds)|-round-(\d+))?$/.exec(hash);
  if (!m) return null;
  if (m[2]) return { tab: "stats", sub: "rounds", apply: function () { statsRoundPick = Number(m[2]); } };
  return { tab: "stats", sub: m[1] || null, apply: m[1] === "rounds" ? function () { statsRoundPick = null; } : null };
}

TAB_VIEWS.stats = statsTabView;
HASH_READERS.push(statsTargetFromHash);
