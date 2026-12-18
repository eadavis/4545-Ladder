/* watch.js - Matchups To Watch: scores each saved game of the round for extra interest (podium and #1 stakes, win streaks, head-to-head history,
   personal bests, new and returning players), and shows the best ones on Current Pairings with a plain sentence for each tag.
   Nothing is stored: every score is worked out from the saved pairings, results and starting ladders. Loaded with pairings.js. */
"use strict";

/* A game needs this many points to be listed, and at most this many games are listed. */
var WATCH_MIN_POINTS = 3, WATCH_MAX_GAMES = 3;

/* Whether the Matchups To Watch panel and its legend are open (kept across redraws). */
var watchPanelOpen = false, watchLegendOpen = false;

/* Every tag: its name, points, family and meaning. Within the "podium" and "streak" families only the highest tag counts toward a game's points
   (all of them are still shown). This list also feeds the "What the Tags Mean" legend. */
var WATCH_GROUPS = [
  { title: "Podium and #1", note: "Only the highest-scoring tag in this group counts toward a game's points. All of them are shown.", family: "podium", tags: [
    { name: "New Regime", points: 5, text: "The challenged player is #1, has not been #1 at the start of any of the last 5 rounds, and has never held #1 before." },
    { name: "Re-Crowned", points: 3, text: "The same, but the player has held #1 before." },
    { name: "Palace Coup", points: 3, text: "A player outside the top 3 challenges a player in it, #1 included." },
    { name: "Perpetual Reign", points: 2, text: "The challenged player has been #1 at the start of this round and the two before it." },
    { name: "Courtiers' Brawl", points: 2, text: "Both players are in the top 3." },
    { name: "Noble Aspirations", points: 2, text: "The challenged player is ranked #4 or #5." },
    { name: "Serial Usurper", points: 1, text: "The challenged player is #1 again after holding it within the last 5 rounds, but not in the round just before." }] },
  { title: "Streaks", note: "Only the highest-scoring tag in this group counts. A forfeit loss ends a win streak. A forfeit win or a no-fault forfeit does not change it. A streak also resets after 3 rounds without activity.", family: "streak", tags: [
    { name: "Siege Breaker", points: 3, text: "Both players have won 3 or more games in a row." },
    { name: "Conqueror's March", points: 2, text: "One player has won 5 or more games in a row." },
    { name: "Knight's Charge", points: 1, text: "One player has won 3 or more games in a row." }] },
  { title: "Head to Head", note: "", family: "", tags: [
    { name: "Bitter Rivals", points: 2, text: "They have met 3 or more times and their wins are within one of each other." },
    { name: "Flawless Victory", points: 1, text: "One player has won every one of their previous meetings (2 or more)." }] },
  { title: "Other", note: "", family: "", tags: [
    { name: "Crowning Achievement", points: 1, text: "A win would give the challenger their best rank yet, and it is in the top 3." },
    { name: "Pawn Promotion", points: 1, text: "A win would give the challenger their best rank yet." },
    { name: "Opening Move", points: 1, text: "The challenger is playing their first game on the ladder. A game that ended in a forfeit does not count, so their next game gets the tag." },
    { name: "On the Rise", points: 1, text: "The challenger has climbed 6 or more places over the last 5 rounds." },
    { name: "Back on the Board", points: 1, text: "A player who was removed from the ladder and added again plays their first game back." }] }];

/* One tag as { name, points, family, text } with a sentence about this game. */
function watchTag(name, text) {
  for (var i = 0; i < WATCH_GROUPS.length; i++) {
    var gr = WATCH_GROUPS[i];
    for (var j = 0; j < gr.tags.length; j++) if (gr.tags[j].name === name) return { name: name, points: gr.tags[j].points, family: gr.family, text: text };
  }
  return null;
}

/* Everything the tags need from the rounds before round r: each player's results in order ("W", "L" or "D"; a forfeit loss counts as "L",
   a forfeit win or a no-fault forfeit is skipped), who has played whom, who has played a game that was not forfeited, and in which rounds. */
function watchHistory(r) {
  var runs = {}, meetings = {}, playedRounds = {};
  function add(id, v) { (runs[id] = runs[id] || []).push(v); }
  pairingsDocs.filter(function (d) { return d.round < r; }).sort(function (a, b) { return a.round - b.round; }).forEach(function (d) {
    (d.pairs || []).forEach(function (g) {
      var k = readResult(g.result), w = g.whiteId, b = g.blackId;
      if (!k.forfeit) { (playedRounds[w] = playedRounds[w] || []).push(d.round); (playedRounds[b] = playedRounds[b] || []).push(d.round); }
      if (k.forfeit) {
        if (k.kind === "win") add(b, "L"); else if (k.kind === "loss") add(w, "L");
        return;
      }
      if (!k.kind) return;
      var key = [w, b].sort().join("|");
      (meetings[key] = meetings[key] || []).push({ round: d.round, winner: k.kind === "win" ? w : k.kind === "loss" ? b : null });
      if (k.kind === "win") { add(w, "W"); add(b, "L"); } else if (k.kind === "loss") { add(w, "L"); add(b, "W"); } else { add(w, "D"); add(b, "D"); }
    });
  });
  return { runs: runs, meetings: meetings, playedRounds: playedRounds, starts: ranksAtRoundStart(), r: r };
}

/* Games won in a row going into the round, or 0 if the player has been inactive for 3 rounds (the same rule the ladder uses). */
function watchStreak(H, id) {
  if (inactiveStreak(id, H.r - 1, null) >= 3) return 0;
  var list = H.runs[id] || [], n = 0;
  for (var i = list.length - 1; i >= 0 && list[i] === "W"; i--) n++;
  return n;
}

/* The player ranked #1 at the start of round m, or null if that round's ladder is not known. */
function watchTopPlayer(H, m) {
  var s = H.starts[m]; if (!s) return null;
  var ids = Object.keys(s);
  for (var i = 0; i < ids.length; i++) if (s[ids[i]] === 1) return ids[i];
  return null;
}

/* True if the player came back to the ladder after being removed (on the ladder, then missing from a later round's starting ladder, then on it again),
   and this is their first game since, with earlier games played before they left. */
function watchReturning(H, id) {
  var rounds = Object.keys(H.starts).map(Number).filter(function (m) { return m <= H.r; }).sort(function (a, b) { return a - b; });
  var seen = false, away = false, back = null;
  rounds.forEach(function (m) {
    if (H.starts[m][id] != null) { if (seen && away) { back = m; away = false; } seen = true; }
    else if (seen) away = true;
  });
  if (back == null) return false;
  var pr = H.playedRounds[id] || [];
  return pr.some(function (m) { return m < back; }) && !pr.some(function (m) { return m >= back; });
}

/* All tags a saved game earns, as [{ name, points, family, text }]. Games without both players' ranks earn none. */
function watchTags(g, H) {
  var c = gameChallengerId(g), t = gameTargetId(g), cr = gameChallengerRank(g), tr = gameTargetRank(g), cn = gameChallengerName(g), tn = gameTargetName(g), r = H.r;
  var tags = [];
  if (cr == null || tr == null) return tags;
  function put(name, text) { var x = watchTag(name, text); if (x && !tags.some(function (y) { return y.name === name; })) tags.push(x); }
  /* podium and #1 */
  if (tr <= 3 && cr > 3) put("Palace Coup", cn + " (#" + cr + ") challenges into the podium against " + tn + " (#" + tr + ").");
  if (tr <= 3 && cr <= 3) put("Courtiers' Brawl", "Two podium players meet: " + cn + " (#" + cr + ") and " + tn + " (#" + tr + ").");
  if (tr === 4 || tr === 5) put("Noble Aspirations", cn + " (#" + cr + ") challenges " + tn + " (#" + tr + ") in the top 5.");
  if (tr === 1) {
    var recent = [], held = false, m;
    for (m = Math.max(1, r - 5); m < r; m++) recent.push(watchTopPlayer(H, m));
    for (m = 1; m < r; m++) if (watchTopPlayer(H, m) === t) held = true;
    if (recent.indexOf(t) < 0) {
      if (held) put("Re-Crowned", tn + " is back at #1 after holding it before.");
      else put("New Regime", tn + " holds #1 for the first time, and this is their first defence.");
    } else if (watchTopPlayer(H, r - 1) !== t) put("Serial Usurper", tn + " has taken #1 back after a short spell away.");
    if (r >= 3 && watchTopPlayer(H, r - 1) === t && watchTopPlayer(H, r - 2) === t) put("Perpetual Reign", tn + " has been #1 for three rounds in a row.");
  }
  /* streaks */
  var sc = watchStreak(H, c), st = watchStreak(H, t);
  if (sc >= 3 && st >= 3) put("Siege Breaker", cn + " (" + sc + " wins in a row) meets " + tn + " (" + st + " wins in a row).");
  var best = sc >= st ? { n: sc, name: cn } : { n: st, name: tn };
  if (best.n >= 5) put("Conqueror's March", best.name + " has won " + best.n + " in a row.");
  else if (best.n >= 3) put("Knight's Charge", best.name + " has won " + best.n + " in a row.");
  /* head to head */
  var meets = H.meetings[[c, t].sort().join("|")] || [], wc = 0, wt = 0;
  meets.forEach(function (x) { if (x.winner === c) wc++; else if (x.winner === t) wt++; });
  if (meets.length >= 3 && Math.abs(wc - wt) <= 1) put("Bitter Rivals", "They have met " + meets.length + " times: " + cn + " won " + wc + ", " + tn + " won " + wt + ", " + (meets.length - wc - wt) + " drawn.");
  else if (meets.length >= 2 && (wc === meets.length || wt === meets.length)) put("Flawless Victory", (wc === meets.length ? cn : tn) + " has won all " + meets.length + " of their meetings.");
  /* other */
  var bestRank = null;
  Object.keys(H.starts).forEach(function (k) { if (Number(k) < r && H.starts[k][c] != null && (bestRank == null || H.starts[k][c] < bestRank)) bestRank = H.starts[k][c]; });
  if (bestRank != null && (H.playedRounds[c] || []).length && tr < bestRank && cr >= bestRank) put(tr <= 3 ? "Crowning Achievement" : "Pawn Promotion", "A win would take " + cn + " to #" + tr + ", their best rank yet.");
  if (!(H.playedRounds[c] || []).length) put("Opening Move", cn + " is playing their first game on the ladder.");
  for (m = Math.max(1, r - 5); m < r; m++) {
    if (H.starts[m] && H.starts[m][c] != null) { if (H.starts[m][c] - cr >= 6) put("On the Rise", cn + " has climbed " + (H.starts[m][c] - cr) + " places over the last 5 rounds."); break; }
  }
  [[c, cn], [t, tn]].forEach(function (x) { if (watchReturning(H, x[0])) put("Back on the Board", x[1] + " is back on the ladder after being removed, and plays their first game since."); });
  return tags;
}

/* A game's points: every tag counts, except that within the podium family and the streak family only the highest counts. */
function watchPoints(tags) {
  var top = { podium: 0, streak: 0 }, sum = 0;
  tags.forEach(function (x) { if (x.family) top[x.family] = Math.max(top[x.family], x.points); else sum += x.points; });
  return sum + top.podium + top.streak;
}

/* The round's games worth watching: [{ index, game, points, tags }], best first (ties go to the game with the best rank involved), at most WATCH_MAX_GAMES. */
function gamesToWatch(doc) {
  if (!doc || !(doc.pairs || []).length) return [];
  var H = watchHistory(doc.round);
  return doc.pairs.map(function (g, i) {
    var tags = watchTags(g, H);
    return { index: i, game: g, tags: tags, points: watchPoints(tags), bestRank: Math.min(g.whiteRank || 999, g.blackRank || 999) };
  }).filter(function (x) { return x.points >= WATCH_MIN_POINTS; }).sort(function (a, b) { return b.points - a.points || a.bestRank - b.bestRank || a.index - b.index; }).slice(0, WATCH_MAX_GAMES);
}

/* How a pair of players last met (a played game, not a forfeit): " They last met in round 19, drawn." or "...won by X.", or "" if they never have. */
function watchLastMet(g, H) {
  var meets = H.meetings[[g.whiteId, g.blackId].sort().join("|")] || [];
  if (!meets.length) return "";
  var last = meets[meets.length - 1];
  var name = last.winner === g.whiteId ? g.whiteName : last.winner === g.blackId ? g.blackName : null;
  return " They last met in round " + last.round + ", " + (name ? "won by " + name : "drawn") + ".";
}

/* One listed game: the players, its tags as chips, and a sentence for each tag. */
function watchCard(x, H) {
  var g = x.game, sorted = x.tags.slice().sort(function (a, b) { return b.points - a.points; });
  return h("li", { class: "watch" },
    h("div", { class: "watch-head" }, h("b", { text: gameChallengerName(g) }), " (#" + gameChallengerRank(g) + ") vs ", h("b", { text: gameTargetName(g) }), " (#" + gameTargetRank(g) + ")"),
    h("div", { class: "chips" }, sorted.map(function (t) { return h("span", { class: "chip hype", title: t.points + (t.points === 1 ? " pt" : " pts") }, t.name); })),
    h("p", { class: "small muted", text: sorted.map(function (t) { return t.text; }).join(" ") + watchLastMet(g, H) }));
}

/* The "What the Tags Mean" list: every tag with its points and meaning, in four groups with matching columns. */
function watchLegend() {
  return h("details", { class: "legend-box", open: watchLegendOpen, ontoggle: function (e) { if (e.target === e.currentTarget) watchLegendOpen = e.target.open; } },
    h("summary", { text: "What the Tags Mean" }),
    WATCH_GROUPS.map(function (gr) {
      return h("div", {}, h("h3", { text: gr.title }), gr.note ? h("p", { class: "small muted", text: gr.note }) : null,
        h("table", { class: "legend" }, h("colgroup", {}, h("col", { class: "c-name" }), h("col", { class: "c-pts" }), h("col", {})),
          h("tbody", {}, gr.tags.map(function (t) {
            return h("tr", {}, h("td", { class: "lg-name", text: t.name }), h("td", { class: "lg-pts", text: t.points + (t.points === 1 ? " pt." : " pts.") }), h("td", { text: t.text }));
          }))));
    }));
}

/* The Matchups To Watch panel under the pairings table, or null when no game reaches the cutoff. picks is the result of gamesToWatch(doc). */
function watchPanel(doc, picks) {
  if (!picks.length) return null;
  var H = watchHistory(doc.round);
  return h("section", { class: "panel", "aria-label": "Matchups To Watch" },
    h("details", { class: "watch-panel", open: watchPanelOpen, ontoggle: function (e) { if (e.target === e.currentTarget) watchPanelOpen = e.target.open; } },
      h("summary", {}, h("span", { class: "watch-count muted small", text: picks.length + (picks.length === 1 ? " game" : " games") }), h("span", { class: "watch-title", text: "Matchups To Watch" })),
      h("ol", { class: "watch-list" }, picks.map(function (x) { return watchCard(x, H); })),
      watchLegend()));
}
