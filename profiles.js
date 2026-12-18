/* profiles.js - Player Profiles: the search box, a player's page, record, cards, ranking chart and the profile form. */
"use strict";

/* A text box with a drop-down of matching players (the kind used to find a player). cfg: inputId, listId, placeholder, options ([{ id, name }]),
   getText() and setText(value) for the typed text, onPick(option), onNoMatch(text) for Enter on text that matches nobody, optional onEmpty() for Enter
   on an empty box, optional onType() on every keystroke, and optional mark(option) giving a small note (such as "(withdrawn)") shown after a name. */
function selectPlayerTextbox(cfg) {
  var opts = cfg.options, active = -1, shown = [], input = null;
  var list = h("ul", { class: "suggest", role: "listbox", "aria-label": "Matching players", id: cfg.listId });
  list.hidden = true;
  var matches = function () {
    var q = cfg.getText().trim().toLowerCase();
    var m = opts.filter(function (o) { return !q || o.name.toLowerCase().indexOf(q) >= 0; });
    if (q) m.sort(function (a, b) { return (a.name.toLowerCase().indexOf(q) === 0 ? 0 : 1) - (b.name.toLowerCase().indexOf(q) === 0 ? 0 : 1); });
    return m;
  };
  var pick = function (o) {
    cfg.setText(""); list.hidden = true;
    try { if (input) input.blur(); } catch (e) {}
    cfg.onPick(o);
  };
  var paint = function () {
    list.textContent = "";
    shown.forEach(function (o, k) {
      var note = cfg.mark ? cfg.mark(o) : null;
      list.appendChild(h("li", { role: "option", class: "suggestion" + (k === active ? " on" : ""), "aria-selected": String(k === active), onmousedown: function (e) { e.preventDefault(); pick(o); } },
        o.name, note ? h("span", { class: "muted small", text: "  " + note }) : null));
    });
    list.hidden = !shown.length;
  };
  var refresh = function () { shown = matches(); active = cfg.getText().trim() && shown.length ? 0 : -1; paint(); };
  var go = function () {
    if (active >= 0 && shown[active]) { pick(shown[active]); return; }
    var q = cfg.getText().trim().toLowerCase();
    if (!q) { if (cfg.onEmpty) cfg.onEmpty(); return; }
    var m = opts.find(function (o) { return o.name.toLowerCase() === q; });
    if (m) { pick(m); return; }
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    cfg.onNoMatch(cfg.getText().trim());
  };
  input = h("input", { id: cfg.inputId, type: "text", autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-controls": cfg.listId, placeholder: cfg.placeholder, value: cfg.getText(),
    onfocus: refresh,
    onblur: function () { list.hidden = true; },
    oninput: function (e) { cfg.setText(e.target.value); if (cfg.onType) cfg.onType(); refresh(); },
    onkeydown: function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); if (!shown.length) refresh(); active = Math.min(active + 1, shown.length - 1); paint(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(active - 1, 0); paint(); }
      else if (e.key === "Tab" && !list.hidden && shown.length) {
        var next = e.shiftKey ? active - 1 : active + 1;
        if (next >= 0 && next < shown.length) { e.preventDefault(); active = next; paint(); var on = list.querySelector(".suggestion.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" }); }
      }
      else if (e.key === "Enter") { e.preventDefault(); go(); }
      else if (e.key === "Escape") { list.hidden = true; }
    } });
  return h("div", { class: "combo" }, input, list);
}

/* The "Find a player" box with its suggestion list. Picking a name opens that player's profile. */
function profileSearchBox() {
  var combo = selectPlayerTextbox({ inputId: "prof-search", listId: "prof-list", placeholder: "Start typing a name", options: knownPlayers(),
    getText: function () { return profileSearchText; }, setText: function (v) { profileSearchText = v; },
    onType: function () { profileSearchMessage = ""; },
    onPick: function (o) { profileSearchMessage = ""; openProfile(o.id); },
    onNoMatch: function (q) { profileSearchMessage = "No player matches \"" + q + "\". Pick a name from the list."; render(); },
    mark: function (o) { return indexOf(o.id) < 0 ? "(withdrawn)" : null; } });
  return h("section", { class: "panel profile-search" },
    h("label", { class: "field", for: "prof-search" }, "Find a player", combo),
    profileSearchMessage ? h("p", { class: "small warn-text", text: profileSearchMessage }) : null);
}

/* True for the player themselves, or a moderator in Moderator view. This only controls what is shown; the database rules allow any signed-in player to write profiles. */
function canEditProfile(id) { return !!id && (viewingAsModerator || playingAsId === id); }

/* A saved start date (YYYY-MM-DD) as a readable date, or null. */
function formatStartDate(iso) {
  if (!iso) return null;
  var t = Date.parse(iso + "T12:00:00Z");
  return isFinite(t) ? new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : null;
}

/* One box of the profile statistics: a small label, a big value, and an optional line under it. */
function statTile(label, value, sub) {
  return h("div", { class: "tile" }, h("span", { class: "stat-label", text: label }), h("span", { class: "stat-value num" }, value), sub ? h("span", { class: "tile-note" }, sub) : null);
}

/* The line chart of a player's rank at the start of each round, with crowns and cups for the podium. points is [{ round, rank }]. */
function rankChart(points) {
  if (points.length < 2) return h("p", { class: "muted", text: points.length ? "Rank history appears once there are two rounds of data." : "No rank history yet." });
  var rlo = Math.min.apply(null, points.map(function (q) { return q.rank; })), rhi = Math.max.apply(null, points.map(function (q) { return q.rank; }));
  var lo = rlo <= 5 ? 1 : Math.floor(rlo / 5) * 5, hi = Math.max(lo + 5, Math.ceil(rhi / 5) * 5);
  var W = 600, L = 58, R = 20, T = 64, B = 36, H = Math.min(520, Math.max(240, T + B + (hi - lo) / 5 * 34));
  var x0 = points[0].round, x1 = points[points.length - 1].round;
  var X = function (r) { return L + (x1 === x0 ? 0 : (r - x0) / (x1 - x0)) * (W - L - R); };
  var Y = function (k) { return T + (k - lo) / (hi - lo) * (H - T - B); };
  var NS = "http://www.w3.org/2000/svg";
  var mkn = function (tag, at, txt) { var e = document.createElementNS(NS, tag); Object.keys(at || {}).forEach(function (k) { e.setAttribute(k, at[k]); }); if (txt != null) e.textContent = txt; return e; };
  var svg = mkn("svg", { viewBox: "0 0 " + W + " " + H, class: "rank-chart", role: "img",
    "aria-label": "Rank at the start of each round, from round " + x0 + " to round " + x1 + ". Best was #" + rlo + ", lowest was #" + rhi + "." });
  var ticks = []; if (lo === 1) ticks.push(1); for (var tk = Math.max(5, Math.ceil(lo / 5) * 5); tk <= hi; tk += 5) ticks.push(tk);
  ticks.forEach(function (k) { svg.appendChild(mkn("line", { x1: L, x2: W - R, y1: Y(k), y2: Y(k), class: "grid" })); svg.appendChild(mkn("text", { x: L - 8, y: Y(k) + 4, "text-anchor": "end", class: "axis" }, "#" + k)); });
  var step = Math.max(1, Math.ceil((x1 - x0 + 1) / 8));
  points.forEach(function (q) { if ((q.round - x0) % step === 0 || (q.round === x1 && (x1 - x0) % step >= step / 2)) svg.appendChild(mkn("text", { x: X(q.round), y: H - 10, "text-anchor": "middle", class: "axis" }, String(q.round))); });
  svg.appendChild(mkn("polyline", { points: points.map(function (q) { return X(q.round) + "," + Y(q.rank); }).join(" "), class: "line" }));
  var gap = x1 === x0 ? 40 : (W - L - R) / (x1 - x0), ms = Math.min(1.1, Math.max(0.4, (gap - 3) / 24));
  points.forEach(function (q) {
    var c = mkn("circle", { cx: X(q.round), cy: Y(q.rank), r: q.rank === rlo ? 5 : 3, class: q.rank === rlo ? "best" : "dot" });
    c.appendChild(mkn("title", {}, "Round " + q.round + ": #" + q.rank));
    svg.appendChild(c);
    if (q.rank <= 3 && q.round >= 2) {
      var kind = q.rank === 1 ? "crown" : "cup", fill = q.rank === 1 ? "var(--medal-gold)" : q.rank === 2 ? "var(--medal-silver)" : "var(--medal-bronze)";
      var g = mkn("g", { transform: "translate(" + (X(q.round) - 12 * ms) + "," + (Y(q.rank) - 8 - 24 * ms) + ") scale(" + ms + ")", class: "medal", "aria-hidden": "true" });
      var paths = kind === "crown" ? ["M2 19h20l1.5-11-5.5 4.5L12 4 6.5 12.5.5 8z"] : ["M7 3h10v6a5 5 0 0 1-10 0z", "M7 5H3v2a4 4 0 0 0 4 4M17 5h4v2a4 4 0 0 1-4 4", "M10.5 14h3v4H17v2.5H7V18h3.5z"];
      paths.forEach(function (d, k) { g.appendChild(mkn("path", { d: d, style: "fill:" + ((kind === "cup" && k === 1) ? "none" : fill) + ";stroke:" + (kind === "cup" && k === 1 ? fill : "var(--medal-edge)"), "stroke-width": kind === "cup" && k === 1 ? 2 : 1, "stroke-linejoin": "round" })); });
      g.appendChild(mkn("title", {}, "Round " + q.round + ": #" + q.rank + (q.rank === 1 ? " (gold crown)" : q.rank === 2 ? " (silver cup)" : " (bronze cup)")));
      svg.appendChild(g);
    }
  });
  return svg;
}

/* Saves the availability and time control typed on the open profile. */
function saveProfile() {
  var draft = profileDraft, id = profileId;
  act(async function () {
    if (!canEditProfile(id)) throw new Error("Only this player or a moderator can edit this profile.");
    var cur = savedProfile(id) || {};
    var next = Object.assign({}, cur); delete next.id;
    next.availability = String(draft.availability || "").trim().slice(0, 200);
    next.preferredTimeControl = String(draft.preferredTimeControl || "").trim().slice(0, 200);
    next.updatedAt = Date.now();
    await db.doc("profiles/" + id).set(next);
    profileDraft = null;
  }, "Profile saved.");
}

/* The list of a player's games on their profile, newest first. */
function profileGameList(games) {
  if (!games.length) return h("p", { class: "muted", text: "No games yet." });
  return h("ul", { class: "feed gamelist" }, games.slice().sort(function (a, b) { return b.round - a.round; }).map(function (g) {
    var label = g.res === "W" ? "Won" : g.res === "L" ? "Lost" : g.res === "D" ? "Draw" : g.res === "N" ? "No-fault forfeit" : "Result not entered";
    if (g.forfeit && (g.res === "W" || g.res === "L")) label += " by forfeit";
    return h("li", { class: "game-row" },
      h("div", { class: "matchup" }, roundLink(g.round, "name-link meta num", "View round " + g.round), "  vs ", profileLink(g.opp, g.oppName)),
      h("div", { class: "meta" }, g.white ? "White" : "Black", " · ", label,
        /^https:\/\//i.test(g.link || "") ? [" · ", h("a", { href: g.link, target: "_blank", rel: "noopener" }, "Game")] : null));
  }));
}

/* The first box of a profile: name, Lichess link, ladder place, and the availability and time control (editable by the player or a moderator). */
function profileHeaderSection(p, i, onLadder, id) {
  var prof = savedProfile(id) || {}, canEdit = canEditProfile(id);
  var draft = profileDraft || (profileDraft = { availability: prof.availability || "", preferredTimeControl: prof.preferredTimeControl || "" });
  var field = function (key, label, inputId) {
    if (!canEdit) return h("div", { class: "profile-field" }, h("span", { class: "stat-label small muted", text: label }), prof[key] ? h("span", { text: prof[key] }) : h("span", { class: "muted", text: "Not set" }));
    return h("div", { class: "profile-field" },
      h("label", { class: "stat-label small muted", for: inputId }, label),
      h("textarea", { id: inputId, maxlength: "200", oninput: function (e) { draft[key] = e.target.value; var c = document.getElementById(inputId + "-n"); if (c) c.textContent = e.target.value.length + " / 200"; } }, draft[key] || ""),
      h("span", { class: "small muted num", id: inputId + "-n", text: (draft[key] || "").length + " / 200" }));
  };
  return h("section", { class: "panel" },
    h("h2", {}, h("span", {}, p.name, h("span", { class: "muted", style: "font-weight:400", text: " - " }), h("a", { class: "small", style: "font-weight:400", href: "https://lichess.org/@/" + encodeURIComponent(p.name), target: "_blank", rel: "noopener" }, "View on Lichess")), onLadder ? h("span", { class: "muted small num", text: "#" + (i + 1) + " on the ladder" }) : null),
    onLadder ? null : h("p", { class: "withdrawn" }, h("b", { text: "Withdrawn. " }), "This player is no longer on the ladder."),
    field("availability", "Availability", "pf-av"),
    field("preferredTimeControl", "Preferred time control", "pf-tc"),
    canEdit ? h("div", { class: "row" }, h("button", { disabled: busy, onclick: saveProfile }, "Save")) : null);
}

/* The "Wins, Draws, Losses" tiles: total, as White and as Black, each with its win rate. summary is from profileRecordSummary. */
function profileWdlTiles(summary) {
  var wdl = function (r) { return r.w + "-" + r.d + "-" + r.l; };
  return h("div", { class: "subsec" },
    h("h3", { text: "Wins, Draws, Losses" }),
    h("div", { class: "tiles three" },
      statTile("Total", wdl(summary.total), "Win rate " + percentText(summary.total.w, summary.decided)),
      statTile("As White", wdl(summary.asWhite), "Win rate " + percentText(summary.asWhite.w, summary.asWhite.w + summary.asWhite.d + summary.asWhite.l)),
      statTile("As Black", wdl(summary.asBlack), "Win rate " + percentText(summary.asBlack.w, summary.asBlack.w + summary.asBlack.d + summary.asBlack.l))));
}

/* The Record box: when they joined, rounds played, current win streak, wins/draws/losses overall and by colour, longest win streak, most played and most beaten. */
function profileRecordSection(id, onLadder, games, summary, firstRound) {
  var joined = formatStartDate((savedProfile(id) || {}).startDate);
  return h("section", { class: "panel" },
    h("h2", { text: "Record" }),
    h("div", { class: "tiles" },
      statTile("On the ladder since", joined || (firstRound ? "Round " + firstRound : "Unknown"), joined ? (firstRound ? "First seen in round " + firstRound : null) : (firstRound ? "Start date not set" : null)),
      statTile("Rounds played", String(summary.roundsPlayed), (!onLadder && games.length ? "Last game in round " + Math.max.apply(null, games.map(function (g) { return g.round; })) : null)),
      statTile("Current win streak", summary.currentStreak + (summary.currentStreak === 1 ? " game" : " games"), null)),
    summary.decided ? h("div", { style: "display:flex;flex-direction:column;gap:22px" },
      profileWdlTiles(summary),
      h("div", { class: "subsec plain" },
        h("div", { class: "tiles three" },
          statTile("Longest win streak", summary.bestStreak + (summary.bestStreak === 1 ? " game" : " games"), null),
          summary.mostPlayed ? statTile("Most played", profileLink(summary.mostPlayed.id, summary.mostPlayed.name), summary.mostPlayed.n + (summary.mostPlayed.n === 1 ? " game" : " games")) : null,
          summary.mostBeaten ? statTile("Most beaten", profileLink(summary.mostBeaten.id, summary.mostBeaten.name), summary.mostBeaten.n + (summary.mostBeaten.n === 1 ? " win" : " wins")) : null)))
      : h("p", { class: "muted", text: "No finished games yet." }));
}

/* The Ladder Rankings box: current and highest rank, podium rounds, biggest jump, and the rank chart. points is [{ round, rank }]. */
function profileRankingsSection(id, i, onLadder, points) {
  var peak = points.length ? Math.min.apply(null, points.map(function (q) { return q.rank; })) : (onLadder ? i + 1 : null);
  var peakRounds = points.filter(function (q) { return q.rank === peak; }).map(function (q) { return q.round; });
  var pod = podiumTotals().find(function (e) { return e.id === id; });
  var jump = biggestJumps().find(function (e) { return e.id === id; });
  return h("section", { class: "panel" },
    h("h2", { text: "Ladder Rankings" }),
    h("div", { class: "tiles" },
      statTile("Current rank", onLadder ? "#" + (i + 1) : "Withdrawn", null),
      statTile("Highest rank", peak ? "#" + peak : "None", peakRounds.length ? "Round " + (peakRounds.length > 3 ? peakRounds[0] + " and " + (peakRounds.length - 1) + " more" : peakRounds.join(", ")) : null),
      (function () {
        var c = pod ? pod.roundsOnPodiumCounts : [0, 0, 0];
        var lines = c.map(function (n, k) { return h("span", { text: n + (n === 1 ? " Round" : " Rounds") + " at #" + (k + 1) }); });
        return h("div", { class: "tile" }, h("span", { class: "stat-label", text: "Podium rounds" }), h("span", { class: "stat-value small-value num" }, lines),
          h("span", { class: "tile-note", text: (pod ? pod.total : 0) + (pod && pod.total === 1 ? " round" : " rounds") + " on the podium. Round 1 not counted." }));
      })(),
      statTile("Biggest jump", jump ? jump.jumpDistance + (jump.jumpDistance === 1 ? " rank" : " ranks") : "None yet", jump ? "Round " + jump.fromRound + "-" + (jump.fromRound + 1) + " (#" + jump.fromRank + " to #" + jump.toRank + ")" : null)),
    rankChart(points));
}

/* The Games box: every game, newest first. */
function profileGamesSection(games, id) {
  if (opponentFilter && opponentFilter.forId !== id) { opponentFilter = null; opponentFilterText = ""; }
  var seen = {}, opponents = [];
  games.forEach(function (g) { if (!seen[g.opp]) { seen[g.opp] = true; opponents.push({ id: g.opp, name: g.oppName || knownPlayerName(g.opp) || g.opp }); } });
  var combo = selectPlayerTextbox({ inputId: "opp-filter", listId: "opp-list", placeholder: "Start typing a name", options: opponents,
    getText: function () { return opponentFilterText; }, setText: function (v) { opponentFilterText = v; },
    onPick: function (o) { opponentFilter = { forId: id, id: o.id, name: o.name }; opponentFilterText = o.name; render(); },
    onNoMatch: function (q) { toast("This player has no games against \"" + q + "\"."); },
    onEmpty: function () { if (opponentFilter) { opponentFilter = null; render(); } } });
  var clear = opponentFilter ? h("button", { class: "ghost", onclick: function () { opponentFilter = null; opponentFilterText = ""; render(); } }, "Clear") : null;
  var shown = opponentFilter ? games.filter(function (g) { return g.opp === opponentFilter.id; }) : games;
  var sm = opponentFilter ? profileRecordSummary(shown) : null;
  return h("section", { class: "panel" },
    h("div", { class: "games-head" }, h("h2", { text: "Games" }),
      h("div", { class: "games-filter" }, h("label", { for: "opp-filter", text: "Show games against" }), combo, clear)),
    sm ? (sm.decided ? profileWdlTiles(sm) : h("p", { class: "small muted", text: "No finished games against " + opponentFilter.name + " yet." })) : null,
    profileGameList(shown));
}

/* The Cards box: the player's yellow and red cards, with expired yellow cards marked. */
function profileCardsSection(id) {
  var cards = cardDocs.filter(function (k) { return k.playerId === id; }).sort(function (a, b) { return (b.round || 0) - (a.round || 0); });
  return h("section", { class: "panel" },
    h("h2", { text: "Cards" }),
    cards.length ? h("ul", { class: "feed" }, cards.map(function (k) {
      var yellow = k.type !== "red", off = yellowCardFallsOffRound(k), expired = yellowCardIsDue(k);
      return h("li", { class: "card-row" + (expired ? " expired" : "") },
        h("div", { class: "matchup" }, h("b", { text: yellow ? "Yellow card" : "Red card" }),
          h("div", { class: "meta", text: "Earned in round " + k.round + (yellow ? (expired ? ". Fell off in round " + off + "." : ". Falls off in round " + off + ".") : ". Does not expire.") + (k.note ? " " + k.note : "") })),
        expired ? h("span", { class: "meta", text: "Expired" }) : null);
    })) : h("p", { class: "muted", text: "No cards." }),
    h("p", { class: "small muted", text: "Cards are recorded by moderators." }));
}

/* The profile page of the player in profileId: the five boxes above, one after another. */
function profileView(d) {
  var id = profileId, i = indexOf(id), onLadder = i >= 0;
  var p = onLadder ? players()[i] : { id: id, name: knownPlayerName(id) };
  var games = gamesOfPlayer(id), summary = profileRecordSummary(games);
  var starts = ranksAtRoundStart();
  var points = Object.keys(starts).map(Number).sort(function (a, b) { return a - b; }).filter(function (R) { return starts[R][id] != null; }).map(function (R) { return { round: R, rank: starts[R][id] }; });
  return h("div", { style: "display:flex;flex-direction:column;gap:14px" }, [
    profileHeaderSection(p, i, onLadder, id),
    profileRecordSection(id, onLadder, games, summary, points.length ? points[0].round : null),
    profileRankingsSection(id, i, onLadder, points),
    profileGamesSection(games, id),
    profileCardsSection(id)
  ]);
}

TAB_VIEWS.profile = function (d) { return [profileSearchBox(), profileView(d)]; };
TAB_VIEWS.me = function () {
  return [profileSearchBox(), h("p", { class: "small muted", text: "Choose your name in Playing as to start on your own profile, or search for any player above." })];
};
