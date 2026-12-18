/* pairings.js - Current Pairings: each player's game for the round, its deadlines and the current ladder. */
"use strict";

function currentPairingsView(doc) {
  var sw = gameDeadlinesWarning(), picks = gamesToWatch(doc);
  return h("div", { style: "display:flex;flex-direction:column;gap:14px" },
    sw ? h("section", { class: "panel", "aria-label": "Game deadlines" }, sw) : null,
    currentPairingsTable(doc, new Set(picks.map(function (x) { return x.index; }))),
    watchPanel(doc, picks),
    currentLadderList(doc));
}

/* The warning box under The Ladder telling players when to contact their opponent and finish their games. */
function gameDeadlinesWarning() {
  var dl = gameDeadlines(); if (!dl.contact && !dl.finish) return null;
  return h("div", { class: "notice warn", style: "margin:0;padding:10px 12px;border:1px solid var(--warn);border-radius:8px" },
    dl.contact ? h("div", {}, h("strong", {}, "Contact your opponent by ", withLocalTimeTip(dl.contact, formatUtcTime(dl.contact)), ".")) : null,
    dl.finish ? h("div", {}, h("strong", {}, "Games must be finished by ", withLocalTimeTip(dl.finish, formatUtcTime(dl.finish)), ".")) : null);
}

/* A time as "Mon 2026-12-14 18:00 UTC", short enough for a narrow table. */
function shortUtcTime(ms) {
  var iso = new Date(ms).toISOString();
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(ms).getUTCDay()] + " " + iso.slice(0, 10) + " " + iso.slice(11, 16) + " UTC";
}

/* Challenger and defender icons for the Pairings table: a sword for the challenger, a shield for the defender. A player who lost gets a broken one. */
var PAIR_SWORD = '<path d="M12 1.2l1.7 2.7V14.2h-3.4V3.9z" fill="currentColor"/><path d="M12 4.4V13" stroke="var(--pill-line)" stroke-width=".7" stroke-linecap="round"/>' +
  '<path d="M7.4 16.3c1.7-.2 3.3-1.2 4.6-1.2s2.9 1 4.6 1.2l-.1-1.1c-1.3-.2-2.7-1.1-4.5-1.1s-3.2.9-4.5 1.1z" fill="currentColor" stroke="currentColor" stroke-width=".8" stroke-linejoin="round"/>' +
  '<rect x="11" y="15.4" width="2" height="4.4" rx=".6" fill="currentColor"/><circle cx="12" cy="21.3" r="1.6" fill="currentColor"/>';
var PAIR_SWORD_BROKEN = '<path d="M9.6 14.2v-4l1.1-.7 1.3 1.2 1.3-1.2 1.1.7v4z" fill="currentColor"/><g transform="translate(5 .3) rotate(28 12 8.8)"><path d="M12 1.2l1.7 2.7v4.9h-3.4V3.9z" fill="currentColor"/></g>' +
  '<path d="M7.4 16.3c1.7-.2 3.3-1.2 4.6-1.2s2.9 1 4.6 1.2l-.1-1.1c-1.3-.2-2.7-1.1-4.5-1.1s-3.2.9-4.5 1.1z" fill="currentColor" stroke="currentColor" stroke-width=".8" stroke-linejoin="round"/>' +
  '<rect x="11" y="15.4" width="2" height="4.4" rx=".6" fill="currentColor"/><circle cx="12" cy="21.3" r="1.6" fill="currentColor"/>';
var PAIR_SHIELD = '<path d="M12 2l8 3v6c0 5-3.6 8.6-8 11-4.4-2.4-8-6-8-11V5z" fill="currentColor"/>';
var PAIR_SHIELD_BROKEN = '<path d="M12 2L4 5v6c0 5 3.6 8.6 8 11l-1-3 2-4-2-4 2-4z" fill="currentColor" transform="translate(-.9 .4) rotate(-3 8 12)"/><path d="M12 2l8 3v6c0 5-3.6 8.6-8 11l-1-3 2-4-2-4 2-4z" fill="currentColor" transform="translate(1.1 1.4) rotate(4 16 12)"/>';

/* How one player's game stands, as "win", "lose", "draw" or "none" (not played yet, or a no-fault forfeit). White is true for the White player. */
function pairingState(game, white) {
  var k = readResult(game.result).kind;
  if (k === "draw") return "draw";
  if (k !== "win" && k !== "loss") return "none";
  return (k === "win") === white ? "win" : "lose";
}

/* The sword (challenger) or shield (defender) icon, with a hover title that says which and how the game went. */
function pairingRoleIcon(challenger, state) {
  var label = (challenger ? "Challenger" : "Defender") + (state === "win" ? " (won)" : state === "lose" ? " (lost)" : "");
  var el = h("span", { class: "pair-icon", title: label, "aria-label": label, role: "img" });
  el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (challenger ? (state === "lose" ? PAIR_SWORD_BROKEN : PAIR_SWORD) : (state === "lose" ? PAIR_SHIELD_BROKEN : PAIR_SHIELD)) + "</svg>";
  return el;
}

/* One player in the Pairings table: a pill, coloured by the result, with the icon on the outer side (left for White, right for Black). */
function pairingPill(game, white) {
  var id = white ? game.whiteId : game.blackId, name = white ? game.whiteName : game.blackName, rank = white ? game.whiteRank : game.blackRank;
  var state = pairingState(game, white), challenger = gameChallengerId(game) === id;
  var text = h("span", { class: "pair-name" }, profileLink(id, name), rank ? " (#" + rank + ")" : "");
  var icon = pairingRoleIcon(challenger, state);
  return h("span", { class: "pair-pill " + state }, white ? [icon, text] : [text, icon]);
}

/* The round's pairings as a table (starred is the set of game positions listed under Matchups To Watch, shown with a sparkle in the first column): who plays whom, and one last column that shows when the game is scheduled (set by a moderator)
   until the result is entered, then the result, which links to the game. */
function currentPairingsTable(doc, starred) {
  var games = (doc && doc.pairs) || [], byes = (doc && doc.byes) || [];
  if (!games.length) return null;
  var cell = function (x, cls) { return h("td", { class: cls, role: "cell" }, x); };
  var rows = games.map(function (x, i) {
    var mine = playingAsId && (x.whiteId === playingAsId || x.blackId === playingAsId), hot = starred && starred.has(i);
    var res = x.result ? (normalizeResult(x.result) || x.result) : "", hasLink = /^https:\/\//i.test(x.link || "");
    var last = res ? (hasLink ? h("a", { href: x.link, target: "_blank", rel: "noopener", title: "Open the game" }, res) : res)
      : x.scheduled ? withLocalTimeTip(x.scheduled, shortUtcTime(x.scheduled)) : "-";
    return h("tr", { class: (mine ? "me-row " : "") + (hot ? "pair-hot" : ""), role: "row" },
      cell(hot ? h("span", { class: "pair-spark", title: "In Matchups To Watch", "aria-label": "In Matchups To Watch" }, "\u2726") : null, "pair-gut"),
      cell(pairingPill(x, true), "pair-side white"),
      cell("VS", "pair-vs"),
      cell(pairingPill(x, false), "pair-side black"),
      cell(last, "pair-result"));
  });
  var head = ["Matchups To Watch", "White", "", "Black", "Result"].map(function (t) { return h("th", { class: "xhead", role: "columnheader", text: t }); });
  return h("section", { class: "panel", "aria-label": "Pairings" },
    h("h2", { text: "Pairings" }),
    h("div", { class: "pairings-wrap" }, h("table", { class: "pairings-table", role: "table" }, h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, head)), h("tbody", { role: "rowgroup" }, rows))),
    h("p", { class: "small muted", text: "A game shows its scheduled time (UTC; hover for your time zone) until its result is entered, then the result, which links to the game. The sword is the challenger and the shield is the defender. Each player is coloured by how the game went: green for a win, red for a loss (with a broken sword or shield), yellow for a draw, and blue for no result yet." }),
    byes.length ? h("p", { class: "small muted", text: "On a bye: " + byes.map(function (id) { var q = players().find(function (z) { return z.id === id; }); return q ? q.name : id; }).join(", ") + "." }) : null);
}

/* The Ladder on Current Pairings: each player's rank and name, a note on their game (result, or not played yet, or bye), and arrows showing
   where they are headed once results are applied (see movement.js). */
function currentLadderList(doc) {
  var ps = players(), games = (doc && doc.pairs) || [], after = ladderAfterResults(doc || {}).map(function (q) { return q.id; });
  return h("section", { class: "panel" },
    h("h2", { text: "The Ladder" }),
    h("p", { class: "small muted", text: "The standings below show the rankings at the start of the current round. The estimated changes in ranking below are not a final determination. Ranking changes are finalized when the next round begins." }),
    arrowKey(true),
    h("ol", { class: "move-list" }, ps.map(function (q, i) {
      var mine = gameForPlayer(games, q.id), g = mine && mine.game, note = "", finished = false;
      if (g) {
        var k = readResult(g.result), outcome = null;
        if (k.kind === "win") outcome = mine.white ? "Win" : "Loss";
        else if (k.kind === "loss") outcome = mine.white ? "Loss" : "Win";
        else if (k.kind === "draw") outcome = "Draw";
        else if (k.kind === "noFault") outcome = "No-fault forfeit";
        if (outcome && k.forfeit && k.kind !== "noFault") outcome += " (by forfeit)";
        finished = !!outcome;
        note = (gameChallengerId(g) === q.id ? "Challenger" : "Defender") + " \u2022 " + (outcome || "Game not played yet");
      } else note = ((doc && doc.byes) || []).indexOf(q.id) >= 0 ? "Taking a bye this round" : "No game this round";
      var places = i - after.indexOf(q.id), own = movedByOwnGame(doc, q.id), n = Math.abs(places), mark;
      if (places !== 0) mark = arrowMark(places > 0 ? "up" : "down", arrowCount(n), own,
        "Moving " + (places > 0 ? "up " : "down ") + n + (n === 1 ? " place" : " places") + ", to #" + (after.indexOf(q.id) + 1) + (own ? "" : ", pushed by other games"));
      else if (g && !finished) mark = arrowMark("wait", 1, false, "Game not played yet");
      else mark = arrowMark("none", 1, false, "No change");
      return h("li", { class: playingAsId && q.id === playingAsId ? "me-row" : "" }, h("span", { class: "mv-rank num", text: "#" + (i + 1) }),
        h("div", { class: "mv-text" }, profileLink(q.id, q.name), h("div", { class: "mv-note", text: note })), mark);
    })));
}

TAB_VIEWS.pairings = function (d, curSaved) { return [currentPairingsView(curSaved)]; };
