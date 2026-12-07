/* pairings.js - Current Pairings: each player's game for the round, its deadlines and the current ladder. */
"use strict";

function currentPairingsView(doc) {
  var yl = yourGameLine(doc), sw = gameDeadlinesWarning();
  return h("div", { style: "display:flex;flex-direction:column;gap:14px" },
    yl || sw ? h("section", { class: "panel", "aria-label": "Your game and deadlines" }, yl, sw) : null,
    currentLadderList(doc));
}

/* The warning box under The Ladder telling players when to contact their opponent and finish their games. */
function gameDeadlinesWarning() {
  var dl = gameDeadlines(); if (!dl.contact && !dl.finish) return null;
  return h("div", { class: "notice warn", style: "margin:0 0 12px;padding:10px 12px;border:1px solid var(--warn);border-radius:8px" },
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

/* "You are playing COLOR against PLAYER." for the selected or logged-in player (or that they have a bye). */
function yourGameLine(doc) {
  if (!playingAsId || indexOf(playingAsId) < 0) return null;
  var mine = gameForPlayer((doc && doc.pairs) || [], playingAsId);
  var st = "margin:0 0 12px;font-weight:600;font-size:1.4em;line-height:1.3";
  if (mine) return h("p", { style: st }, "You are playing " + (mine.white ? "White" : "Black") + " against ", profileLink(mine.opponentId, mine.opponentName), ".");
  if (((doc && doc.byes) || []).indexOf(playingAsId) >= 0) return h("p", { style: st, text: "You are taking a bye this round." });
  return null;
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
