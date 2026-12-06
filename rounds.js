/* rounds.js - Past Rounds and the round statistics. */
"use strict";

/* ---------- past rounds ---------- */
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
    return { n: q.pairingNumber || i + 1, whiteId: q.whiteId, whiteName: q.whiteName, whiteRank: rk(q.whiteId, q.whiteRank), blackId: q.blackId, blackName: q.blackName, blackRank: rk(q.blackId, q.blackRank), kind: k.kind, forfeit: k.forfeit, result: q.result, link: q.link };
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
  var ranked = games.filter(function (g) { return g.whiteRank && g.blackRank; });
  info.challengeGaps = ranked.map(function (g) { return g.whiteRank - g.blackRank; });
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
    statLine("Challenger (White) win rate", decided ? percentText(info.whiteWins, decided) : "n/a"),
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

/* One round on the Past Rounds tab: a collapsible list of its pairings with a Stats section inside. */
function roundSection(info) {
  var roundNumber = info.round, g = info.games, sum = "Round " + roundNumber + (roundNumber === round() ? " (current)" : "") + " · " + plural(g.length, "pairing") + " · " + plural(info.whiteWins, "White win") + " · " + plural(info.blackWins, "Black win") + " · " + plural(info.draws, "draw");
  return h("details", { class: "round-details", id: "round-" + roundNumber, open: openRoundSections.has(roundNumber), ontoggle: function (e) { if (e.target !== e.currentTarget) return; if (e.target.open) openRoundSections.add(roundNumber); else openRoundSections.delete(roundNumber); } },
    h("summary", { text: sum }),
    h("ul", { class: "feed pairing-list", style: "padding:8px 0 0;list-style:none;margin:0" }, g.map(function (x) {
      return h("li", { class: playingAsId && (x.whiteId === playingAsId || x.blackId === playingAsId) ? "me-row" : "" },
        h("div", { class: "matchup" }, h("span", { class: "meta num", text: "Pairing " + x.n + "  " }),
          profileLink(x.whiteId, x.whiteName), x.whiteRank ? " (#" + x.whiteRank + ")" : "", " vs ", profileLink(x.blackId, x.blackName), x.blackRank ? " (#" + x.blackRank + ")" : ""),
        h("div", { class: "meta" }, x.result ? "Result " + (normalizeResult(x.result) || x.result) : "No result entered",
          /^https:\/\//i.test(x.link || "") ? [" · ", h("a", { href: x.link, target: "_blank", rel: "noopener" }, "Game")] : null));
    })),
    h("details", { class: "round-details stats-details", style: "margin-top:12px", open: pastStatsOpen.has(roundNumber), ontoggle: function (e) { if (e.target !== e.currentTarget) return; if (e.target.open) pastStatsOpen.add(roundNumber); else pastStatsOpen.delete(roundNumber); } },
      h("summary", { text: "Round " + roundNumber + " Stats" }), roundStatsView(info)));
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
  maxBy("Most White (challenger) wins", function (i) { return i.whiteWins; }, null, ["win"]);
  maxBy("Most Black (challenged) wins", function (i) { return i.blackWins; }, null, ["win"]);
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

/* The Past Rounds tab. */
function pastRoundsView() {
  var docs = pairingsDocs.filter(function (x) { return (x.pairs || []).length; }).sort(function (a, b) { return b.round - a.round; });
  if (!docs.length) return h("section", { class: "panel empty" }, h("h2", { text: "Past Rounds" }), h("p", { class: "muted", text: "No rounds have been loaded yet." }));
  var infos = docs.map(summarizeRound);
  return h("section", { class: "panel" },
    h("h2", { text: "Past Rounds" }),
    h("details", { class: "round-details", open: recordsOpen, ontoggle: function (e) { if (e.target !== e.currentTarget) return; recordsOpen = e.target.open; } },
      h("summary", { text: "Round Records" }), roundRecordsView(infos)),
    infos.map(roundSection));
}

TAB_VIEWS.rounds = function () { return [pastRoundsView()]; };
