/* stats.js - Podium Stats and Biggest Jump. */
"use strict";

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
  var rows = biggestJumps();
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

/* The Podium Stats tab: a table of rounds at #1, #2 and #3 per player, the highest value in each column highlighted;
   tapping a player lists which rounds. */
function podiumStatsView() {
  var rows = podiumTotals();
  if (!rows.length) return h("section", { class: "panel empty" }, h("h2", { text: "Podium Stats" }), h("p", { class: "muted", text: "No rounds have been loaded yet. Stats appear once past rounds are imported or recorded." }));
  var highestInColumn = [0, 0, 0, 0];
  rows.forEach(function (e) { e.roundsOnPodiumCounts.concat([e.total]).forEach(function (v, i) { if (v > highestInColumn[i]) highestInColumn[i] = v; }); });
  var countCell = function (v, i) { return h("span", { class: "num" + (v > 0 && v === highestInColumn[i] ? " top" : ""), text: String(v) }); };
  return h("section", { class: "panel" },
    h("h2", { text: "Podium Stats" }),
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

TAB_VIEWS.stats = function () { return [podiumStatsView()]; };
TAB_VIEWS.jump = function () { return [biggestJumpView()]; };
