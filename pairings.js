/* pairings.js - Current Pairings: each player's game for the round, its deadlines and the current ladder. */
"use strict";

function currentPairingsView(doc) {
  var sw = gameDeadlinesWarning();
  return h("div", { style: "display:flex;flex-direction:column;gap:14px" },
    sw ? h("section", { class: "panel", "aria-label": "Game deadlines" }, sw) : null,
    currentPairingsTable(doc),
    currentLadderList(doc));
}

/* The warning box under The Ladder telling players when to contact their opponent and finish their games. */
function gameDeadlinesWarning() {
  var dl = gameDeadlines(); if (!dl.contact && !dl.finish) return null;
  return h("div", { class: "notice warn", style: "margin:0;padding:10px 12px;border:1px solid var(--warn);border-radius:8px" },
    dl.contact ? h("div", {}, h("strong", {}, "Contact your opponent by ", withLocalTimeTip(dl.contact, formatUtcTime(dl.contact)), ".")) : null,
    dl.finish ? h("div", {}, h("strong", {}, "Games must be finished by ", withLocalTimeTip(dl.finish, formatUtcTime(dl.finish)), ".")) : null);
}

/* A player's game among a round's saved games, or null if they have none. A new pairing made by the moderator replaces the original game.
   Returns { game, white, opponentId, opponentName }. In a saved game, blackId is the challenged player and whiteId is the challenger. */
function gameForPlayer(games, id) {
  var mine = games.filter(function (x) { return x.blackId === id || x.whiteId === id; });
  var g = mine.find(function (x) { return x.source === "repairing"; }) || mine[0];
  if (!g) return null;
  var white = g.whiteId === id;
  return { game: g, white: white, opponentId: white ? g.blackId : g.whiteId, opponentName: white ? g.blackName : g.whiteName };
}

/* A time as "Mon 2026-12-14 18:00 UTC", short enough for a narrow table. */
function shortUtcTime(ms) {
  var iso = new Date(ms).toISOString();
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(ms).getUTCDay()] + " " + iso.slice(0, 10) + " " + iso.slice(11, 16) + " UTC";
}

/* The round's pairings as a table: who plays whom, and one last column that shows when the game is scheduled (set by a moderator)
   until a result is entered, then the result and a link to the game. Returns null when no pairings are saved yet. */
function currentPairingsTable(doc) {
  var games = (doc && doc.pairs) || [], byes = (doc && doc.byes) || [];
  if (!games.length) return null;
  var cell = function (x, cls) { return h("td", cls ? { class: cls } : {}, x); };
  var rows = games.map(function (x, i) {
    var mine = playingAsId && (x.whiteId === playingAsId || x.blackId === playingAsId);
    var res = x.result ? (normalizeResult(x.result) || x.result) : "", hasLink = /^https:\/\//i.test(x.link || "");
    var last = res ? (hasLink ? [res, " · ", h("a", { href: x.link, target: "_blank", rel: "noopener" }, "Game")] : res)
      : x.scheduled ? withLocalTimeTip(x.scheduled, shortUtcTime(x.scheduled)) : "-";
    return h("tr", { class: mine ? "me-row" : "" },
      cell(String(i + 1)),
      cell([profileLink(x.whiteId, x.whiteName), x.whiteRank ? " (#" + x.whiteRank + ")" : ""], "pairing-cell"),
      cell([profileLink(x.blackId, x.blackName), x.blackRank ? " (#" + x.blackRank + ")" : ""], "pairing-cell"),
      cell(last, "pairing-cell"));
  });
  var head = ["Pairing", "White", "Black", "Scheduled / Result"].map(function (t) { return h("th", { class: "xhead", text: t }); });
  return h("section", { class: "panel", "aria-label": "Pairings" },
    h("h2", { text: "Pairings" }),
    h("div", { class: "pairings-wrap" }, h("table", { class: "pairings-table" }, h("thead", {}, h("tr", {}, head)), h("tbody", {}, rows))),
    h("p", { class: "small muted", text: "White is the challenger. A game shows its scheduled time (UTC; hover for your time zone) until its result is entered, then the result and a link to the game." }),
    byes.length ? h("p", { class: "small muted", text: "On a bye: " + byes.map(function (id) { var q = players().find(function (z) { return z.id === id; }); return q ? q.name : id; }).join(", ") + "." }) : null);
}

function currentLadderList(doc) {
  var ps = players(), games = (doc && doc.pairs) || [];
  return h("section", { class: "panel" },
    h("h2", { text: "The Ladder" }),
    h("ol", { class: "feed pairing-list" }, ps.map(function (q, i) {
      var mine = gameForPlayer(games, q.id), g = mine && mine.game, white = mine && mine.white, outcome = null, label = "";
      if (g) {
        var k = readResult(g.result);
        if (k.kind === "win") outcome = white ? "win" : "loss";
        else if (k.kind === "loss") outcome = white ? "loss" : "win";
        else if (k.kind === "draw" || k.kind === "noFault") outcome = "draw";
        if (outcome) label = (outcome === "win" ? "Win" : outcome === "loss" ? "Loss" : "Draw") + (k.forfeit ? " (by forfeit)" : "");
        if (k.kind === "noFault") label = "No-fault forfeit";
      }
      var onBye = ((doc && doc.byes) || []).indexOf(q.id) >= 0;
      return h("li", { class: (outcome ? "res-" + outcome : "") + (playingAsId && q.id === playingAsId ? " me-row" : "") }, h("div", { class: "matchup" }, h("span", { class: "meta num", text: "#" + (i + 1) + "  " }),
        profileLink(q.id, q.name),
        g ? h("div", { class: "meta split" }, h("span", {}, "Playing " + (white ? "White" : "Black") + " against ", profileLink(mine.opponentId, mine.opponentName)), label ? h("span", { class: "pairing-result", text: label }) : null)
          : (onBye ? h("div", { class: "meta", text: "Taking a bye this round." }) : null)));
    })));
}

TAB_VIEWS.pairings = function (d, curSaved) { return [currentPairingsView(curSaved)]; };
