/* movement.js - Ladder movement: the ladder as it will be after this round's results, and the arrows that show a player's move. */

/* Whether the arrows key is open (kept across redraws). */
var arrowKeyOpen = false;

/* A win for the challenger puts them just above the opponent, a draw just below. A loss or no-fault result changes nothing. (Whether the challenger won depends on their colour: see challengerOutcome.) */
function ladderAfterResults(doc) {
  var order = players().map(function (p) { return Object.assign({}, p); });
  (doc.pairs || []).slice().sort(function (x, y) { return (gameTargetRank(x) || 0) - (gameTargetRank(y) || 0); }).forEach(function (g) {
    var k = challengerOutcome(g);
    if (k !== "win" && k !== "draw") return;
    var ci = order.findIndex(function (p) { return p.id === gameChallengerId(g); }), oi = order.findIndex(function (p) { return p.id === gameTargetId(g); });
    if (ci < 0 || oi < 0 || ci < oi) return;
    var ch = order.splice(ci, 1)[0];
    order.splice(k === "win" ? oi : oi + 1, 0, ch);
  });
  return order;
}

/* How many arrows a move of this many places gets on Current Pairings: 1 for a short move, 2 for a move up to the normal challenge reach,
   3 for a move beyond it. A short move is at most 40% of the reach, rounded (never under 1): reach 5 gives 1-2, 3-5 and 6 or more places. */
function arrowCount(places) {
  var reach = challengeReach(), shortest = Math.max(1, Math.round(reach * 0.4));
  return places <= shortest ? 1 : places <= reach ? 2 : 3;
}

/* The places covered by each arrow count right now, as { short: n, reach: n }, for the key's wording. */
function arrowTiers() { var reach = challengeReach(); return { short: Math.max(1, Math.round(reach * 0.4)), reach: reach }; }

/* One triangle as SVG markup (fixed text, no player data). A halo in the row colour keeps overlapping arrows apart. */
function arrowShape(up, solid) {
  var pts = up ? "10,2.1 18.5,16.8 1.5,16.8" : "10,16.8 18.5,2.1 1.5,2.1";
  return '<svg viewBox="0 0 20 18" aria-hidden="true"><polygon class="halo" points="' + pts + '"/><polygon points="' + pts + '" ' + (solid ? 'fill="currentColor"' : 'fill="none"') + ' stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
}
var ARROW_DASH = '<svg viewBox="0 0 20 18" aria-hidden="true"><line x1="4" y1="9" x2="16" y2="9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';
var ARROW_WAIT = '<svg viewBox="0 0 20 18" aria-hidden="true"><circle cx="10" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

/* The marker itself. kind is "up", "down", "none" (no change) or "wait" (game not played yet). count is 1-3 arrows, own is true for a solid arrow
   (the player's own game moved them) and false for a hollow one (other games pushed them). small makes it a one-line size for the ladder's rank column. */
function arrowMark(kind, count, own, label, small) {
  var el = h("span", { class: "mv " + kind + ((kind === "up" || kind === "down") && !own ? " other" : "") + (small ? " mv-small" : ""), title: label, "aria-label": label, role: "img" });
  el.innerHTML = kind === "wait" ? ARROW_WAIT : kind === "none" ? ARROW_DASH : new Array(count + 1).join(arrowShape(kind === "up", own));
  return el;
}

/* A player's game among a round's saved games, or null if they have none. A new pairing made by the moderator replaces the original game.
   Returns { game, white, opponentId, opponentName }. In a saved game, whiteId and blackId are the players who had White and Black. */
function gameForPlayer(games, id) {
  var mine = games.filter(function (x) { return x.blackId === id || x.whiteId === id; });
  var g = mine.find(function (x) { return x.source === "repairing"; }) || mine[0];
  if (!g) return null;
  var white = g.whiteId === id;
  return { game: g, white: white, opponentId: white ? g.blackId : g.whiteId, opponentName: white ? g.blackName : g.whiteName };
}

/* True when this player's own game in that round moved them: a challenger who won or drew, or a target who lost to a challenger. */
function movedByOwnGame(doc, id) {
  var mine = gameForPlayer((doc && doc.pairs) || [], id), g = mine && mine.game;
  if (!g) return false;
  var outcome = challengerOutcome(g);
  return gameChallengerId(g) === id ? (outcome === "win" || outcome === "draw") : outcome === "win";
}

/* "What the Arrows Mean": a collapsible key. projected is true on Current Pairings (arrows for where players are headed, 1-3 arrows) and false on
   Issue Challenges (one arrow and the number of places moved since last round). */
function arrowKey(projected) {
  var t = arrowTiers();
  function row(mark, text) { return h("li", {}, mark, h("span", { text: text })); }
  var rows = projected ? [
    row(arrowMark("up", 1, true, "One arrow"), "Moves up 1" + (t.short > 1 ? " to " + t.short : "") + (t.short > 1 ? " places" : " place") + ". A challenger who wins takes their opponent's place, and a draw puts them just below it."),
    t.reach > t.short ? row(arrowMark("up", 2, true, "Two arrows"), "Moves up " + (t.short + 1) + (t.reach > t.short + 1 ? " to " + t.reach : "") + " places, the most a challenger can normally climb.") : null,
    row(arrowMark("up", 3, true, "Three arrows"), "Moves up " + (t.reach + 1) + " or more places. Only a new player can climb this far."),
    row(arrowMark("down", 1, true, "Down, own game"), "Moves down because they lost to a challenger. More arrows for a bigger move, as above."),
    row(arrowMark("down", 1, false, "Down, other games"), "Moves down because a challenger above them moved up past them."),
    row(arrowMark("none", 1, false, "No change"), "No change. Their game is finished and their place stays the same, or they have no game this round."),
    row(arrowMark("wait", 1, false, "Not played yet"), "Their game has not been played yet.")
  ] : [
    row(arrowMark("up", 1, true, "Up, own game"), "Moved up because of their own game: a challenger who won or drew."),
    row(arrowMark("up", 1, false, "Up, bumped"), "Moved up without their own game moving them, usually because a player above them left or was passed."),
    row(arrowMark("down", 1, true, "Down, own game"), "Moved down because they lost to a challenger."),
    row(arrowMark("down", 1, false, "Down, other games"), "Moved down because other players moved up past them."),
    row(arrowMark("none", 1, false, "No change"), "Stayed in the same place.")
  ];
  return h("details", { class: "legend-box", open: arrowKeyOpen, ontoggle: function (e) { if (e.target === e.currentTarget) arrowKeyOpen = e.target.open; } },
    h("summary", { text: "What the Arrows Mean" }),
    h("p", { class: "small muted", text: projected ? "The arrows show where each player is headed in the next ladder, based on the results entered so far. More arrows mean a bigger move. A solid arrow means the player's own game moved them, and a hollow arrow means other games pushed them."
      : "The arrow beside each rank shows how far the player moved since the start of last round, with the number of places beside it. A solid arrow means their own game moved them, and a hollow arrow means other games pushed them." }),
    h("ul", { class: "mv-legend" }, rows));
}
