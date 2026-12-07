/* rounds.js - Past Rounds and the round statistics. */
"use strict";

/* ---------- past rounds ---------- */
/* One round on the Past Rounds tab: its totals, its pairings and a link to its stats. */
function roundSection(info) {
  var roundNumber = info.round, g = info.games, sum = plural(g.length, "pairing") + " · " + plural(info.whiteWins, "White win") + " · " + plural(info.blackWins, "Black win") + " · " + plural(info.draws, "draw");
  return h("div", { class: "round-body" },
    h("p", { class: "meta", text: sum }),
    h("ul", { class: "feed pairing-list", style: "padding:0;list-style:none;margin:0" }, g.map(function (x) {
      return h("li", { class: playingAsId && (x.whiteId === playingAsId || x.blackId === playingAsId) ? "me-row" : "" },
        h("div", { class: "matchup" }, h("span", { class: "meta num", text: "Pairing " + x.n + "  " }),
          profileLink(x.whiteId, x.whiteName), x.whiteRank ? " (#" + x.whiteRank + ")" : "", " vs ", profileLink(x.blackId, x.blackName), x.blackRank ? " (#" + x.blackRank + ")" : ""),
        h("div", { class: "meta" }, x.result ? "Result " + (normalizeResult(x.result) || x.result) : "No result entered",
          /^https:\/\//i.test(x.link || "") ? [" · ", h("a", { href: x.link, target: "_blank", rel: "noopener" }, "Game")] : null));
    })),
    h("div", { class: "meta", style: "margin-top:12px" }, statsRoundLink(roundNumber, "Round " + roundNumber + " Stats")));
}

/* The Past Rounds tab: a drop-down of the finished rounds (newest first, the newest showing at first) and the chosen round's pairings. */
function pastRoundsView() {
  var infos = pastRoundSummaries();
  if (!infos.length) return h("section", { class: "panel empty" }, h("h2", { text: "Past Rounds" }), h("p", { class: "muted", text: "No rounds have been loaded yet." }));
  var info = infos.find(function (i) { return i.round === pastRoundPick; }) || infos[0];
  var menu = h("label", { class: "field" }, "Round",
    h("select", { class: "compact-select", onchange: function (e) { pastRoundPick = Number(e.target.value); try { location.hash = "round-" + pastRoundPick; } catch (x) {} render(); } },
      infos.map(function (i) { return h("option", { value: String(i.round), selected: i.round === info.round, text: "Round " + i.round }); })));
  return h("section", { class: "panel" },
    h("h2", { text: "Past Rounds" }), menu,
    roundSection(info),
    h("p", { class: "small muted" }, "Round statistics are on the Stats tab: ", statsRoundLink(null, "Round Records"), "."));
}

TAB_VIEWS.rounds = function () { return [pastRoundsView()]; };
