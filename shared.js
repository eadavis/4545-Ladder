/* shared.js - Shared by every page: state, helpers, challenge and immunity rules, the page framework (render, tabs, masthead), profile and round links. */
"use strict";

/* ---------- tiny DOM helper ---------- */
function h(tag, props) {
  var e = document.createElement(tag);
  props = props || {};
  Object.keys(props).forEach(function (k) {
    var v = props[k];
    if (v == null || v === false) return;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  });
  for (var i = 2; i < arguments.length; i++) {
    var kids = [].concat(arguments[i]);
    for (var j = 0; j < kids.length; j++) {
      var c = kids[j];
      if (c == null || c === false) continue;
      e.append(c && c.nodeType ? c : document.createTextNode(String(c)));
    }
  }
  return e;
}

/* ---------- state ----------
   Every page-level variable lives in this block, grouped by what it is for. */

/* Connections to the platform (all null until startPage has run). */
var db = null, user = null, downloads = null;

/* Who is looking: isModerator is the real permission from the platform, so a player can never set it.
   viewingAsModerator is isModerator AND the Moderator/Player toggle (viewAs) not set to "player"; it decides what is shown.
   canWrite is false when the platform says this viewer may not save. playingAsId is the player chosen in "Playing as". */
var isModerator = false, viewingAsModerator = false, viewAs = "mod", canWrite = true;

var playingAsId = null;

/* Loading state. dataLoaded.ladder turns true once the ladder first arrives. */
var dataLoaded = { ladder: false };

var loadingIsSlow = false, dbMissing = false, loadError = null;

/* Profiles and Past Rounds screens: the "Find a player" text and message, which round sections are open on the Past Rounds tab
   (and which stats/records boxes), the round to scroll to after a link, and the player-name lookup (rebuilt when the data changes). */
var profileSearchText = "", profileSearchMessage = "", opponentFilter = null, opponentFilterText = "";

var pastRoundPick = null, crosstablePair = null, statsRoundPick = null, includeFormerPlayers = true;

var knownNamesCache = null;

/* Export/Restore: the backup file chosen for restoring (waiting for confirmation) and the message shown under the file box. */
var backupToRestore = null, restoreMessage = "";

var warningNotice = ""; /* shown at the top of the page when a permission check could not be completed */

/* Live data from the database (each list is replaced whenever the database changes). */
var ladder = null, challenges = [], byesAndRevocations = [], pairingsDocs = [], inactivityDocs = [], cardDocs = [], profileDocs = [];

/* Which tab is showing. currentTab is null to open on whichever of Current Pairings or Issue Challenges players currently see;
   tabIsAutomatic is true for the one render where that automatic choice is in use. */
var currentTab = null, tabIsAutomatic = false, askedTab = null;

/* Redrawing: the page redraws on every database change, but waits while someone is typing in a box. */
var userIsTyping = false, redrawPending = false, busy = false;

var confirmKey = null; /* which "Are you sure?" box is open */

var toastTimer = null;

/* Pairing attempts made on the Run Pairings tool (not saved until the moderator picks one). */
var pairingAttempts = [], lastAttemptNumber = 0, chosenOpponent = {};

/* Open or closed sections, and the profile being viewed. */
var subtabNow = {}, openModeratorRounds = new Set();

var profileId = null, profileDraft = null;

/* Moderator Tools: typed-in values that have not been saved yet. */
var contactByDraft = null, finishByDraft = null, cutoffDraft = null, nextRoundCutoffDraft = null, cutoffTimer = null;

var reachDraft = null; /* Challenge Reach box */

var inactivityDraft = { playerId: "", type: "strike1", round: "", rank: "" };

var cardDraft = { playerId: "", type: "yellow", round: "", note: "" };

var newPlayerUsername = "", playerToRemoveId = "", yellowCardRoundsDraft = null;

var pastRoundDraft = { round: "", text: "" }, pastRoundDraftOpen = false;

var pastedLadderText = "", pendingLadderImport = null, ladderImportError = "", importProgress = "";

var actCache = null, unsavedInactivity = [];

var appEl = document.getElementById("app");

/* ---------- derived values ---------- */
/* The players in ladder order (rank 1 first). Empty before a ladder exists. */
function players() { return (ladder && ladder.players) || []; }

/* The current round number. */
function round() { return (ladder && ladder.round) || 1; }

/* Challenge Reach: how many spots above themselves a player may challenge. */
function challengeReach() { return ladder && ladder.challengeReach != null ? ladder.challengeReach : 5; }

/* A player's place on the ladder as a 0-based position (rank 1 is 0), or -1 if not on it. */
function indexOf(id) { return players().findIndex(function (p) { return p.id === id; }); }

/* Reads this round's byes, immunity revocations and challenges from the database lists. Everything that needs them is handed this result, called d:
     d.challenges        every challenge this round, oldest first (challenges are cleared when a round starts)
     d.byeRequests       Map of player id to the id of their bye request this round
     d.immunityRevoked   Set of player ids who gave up their immunity since the round began
     d.byeCount          Map of player id to the number of byes they have ever requested */
function challengeState() {
  var importedAt = Math.max((ladder && ladder.importedAt) || 0, (ladder && ladder.roundStartedAt) || 0);
  var d = { immunityRevoked: new Set(), byeRequests: new Map(), byeCount: new Map(), challenges: [] };
  byesAndRevocations.forEach(function (m) {
    if (m.type === "revoke" && (m.at || 0) >= importedAt) d.immunityRevoked.add(m.playerId);
    if (m.type === "bye") {
      d.byeCount.set(m.playerId, (d.byeCount.get(m.playerId) || 0) + 1);
      if (m.round === round()) d.byeRequests.set(m.playerId, m.id);
    }
  });
  d.challenges = challenges.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
  return d;
}

/* Immunity is earned: a player who was the challenged (higher ranked) player in last round's pairings, and who has
   someone above them on the ladder they could legally challenge, is immune this round. Before any round has been
   recorded, the sheet's own immunity flag is used. */
var earnedImmunityCache = null;

function earnedImmunity() {
  if (earnedImmunityCache) return earnedImmunityCache;
  var prev = pairingsDocs.find(function (x) { return x.round === round() - 1 && (x.pairs || []).length; });
  var set = null;
  if (prev) {
    set = new Set();
    var ps = players();
    (prev.pairs || []).forEach(function (g) {
      var tg = gameTargetId(g), mi = indexOf(tg);
      if (mi < 1) return;
      for (var ti = mi - 1; ti >= 0; ti--) {
        if (mi - ti > challengeReach() && !isNewPlayer(tg)) break;
        if (!playedLastRoundTogether(tg, ps[ti].id)) { set.add(tg); break; }
      }
    });
  }
  earnedImmunityCache = { set: set };
  return earnedImmunityCache;
}

/* True when the player has immunity this round (earned from last round, or the imported flag before any round is recorded), even if they revoked it. */
function hasImmunity(p) { var e = earnedImmunity(); return e.set ? e.set.has(p.id) : !!p.earnedImmune; }

/* True when the player is immune right now: they have immunity and have not waived it. */
function isImmune(p, d) { return hasImmunity(p) && !d.immunityRevoked.has(p.id); }

/* ladder at the start of the previous round, for rank change and "new" players */
function previousRoundRanks() {
  var doc = pairingsDocs.find(function (x) { return x.round === round() - 1; });
  return doc && doc.start && Object.keys(doc.start).length ? doc.start : null;
}

/* True for a player who was not on the ladder at the start of last round. New players may challenge anyone above them. */
function isNewPlayer(id) { var s = previousRoundRanks(); return !!s && s[id] == null; }

/* The ladder as it stands now, as { playerId: rank }. */
function currentRanks() { var o = {}; players().forEach(function (p, i) { o[p.id] = i + 1; }); return o; }

/* ---------- feedback ---------- */
/* Shows a short message at the bottom of the page (red for errors). */
function toast(text, isErr, quiet) {
  var t = document.getElementById("toast");
  t.textContent = text;
  t.className = isErr ? "err" : quiet ? "quiet" : "";
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.hidden = true; }, isErr ? 7000 : quiet ? 1500 : 3500);
}

/* Turns a database error into a message a player can act on. */
function errText(e) {
  return PLATFORM.errorText(e && e.code) || (e && e.message) || "Something went wrong. Try again.";
}

/* Runs a save: blocks double clicks (busy), shows okMsg on success or the error in plain words, then redraws. */
async function act(fn, okMsg, quiet) {
  if (busy) return;
  busy = true; render();
  try { await fn(); if (okMsg) toast(okMsg, false, quiet); }
  catch (e) { toast(errText(e), true); }
  finally { busy = false; confirmKey = null; render(); }
}

/* Opens the "Are you sure?" box named key (confirmKey). */
function ask(key) { confirmKey = key; render(); }

/* ---------- actions ---------- */
/* 1 -> "1st", 2 -> "2nd", and so on. */
function ordinal(n) { return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : n + "th"; }

/* ---------- challenge cutoff (UTC) ---------- */
/* Hover text with the time in the viewer's own time zone. */
function localTimeTip(ms) {
  if (!isFinite(ms) || ms == null) return null;
  try { return "Your time: " + new Date(ms).toLocaleString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short" }); } catch (e) { return null; }
}

/* Wraps a displayed time so hovering shows it in the viewer's own time zone. */
function withLocalTimeTip(ms, text) { return h("span", { title: localTimeTip(ms), style: "cursor:help;text-decoration:underline dotted;text-underline-offset:3px" }, text); }

/* When challenges close for this round (milliseconds), or null if no cutoff is saved. */
function challengeCutoffTime() { return ladder && ladder.cutoff ? ladder.cutoff : null; }

/* {playerId: the opponent from that player's most recent game in an earlier round}. */
function lastOpponentById() {
  var m = {}, r = round();
  pairingsDocs.filter(function (x) { return x.round < r; }).sort(function (a, b) { return a.round - b.round; })
    .forEach(function (doc) { (doc.pairs || []).forEach(function (p) { m[p.blackId] = p.whiteId; m[p.whiteId] = p.blackId; }); });
  return m;
}

/* Two players can't meet twice running: true while each one's most recent game was against the other. */
function playedLastRoundTogether(x, y) { var m = lastOpponentById(); return m[x] === y && m[y] === x; }

/* Reads result text like "1F-0F" into { kind: "win" | "loss" | "draw" | "noFault" | null, forfeit: true/false }. kind is null when the text is not a result. */
function readResult(r) {
  var s = String(r || "").toUpperCase().replace(/\s+/g, "").replace(/½/g, "0.5").replace(/1\/2/g, "0.5").replace(/[–—]/g, "-");
  var m = /^([0-9.]+[XF]?)-([0-9.]+[XF]?)$/.exec(s);
  if (!m) return { kind: null, forfeit: false };
  var x = m[1].replace(/[XF]/g, ""), y = m[2].replace(/[XF]/g, ""), forfeit = /[XF]/.test(s);
  if (x === "1" && y === "0") return { kind: "win", forfeit: forfeit };
  if (x === "0" && y === "1") return { kind: "loss", forfeit: forfeit };
  if (x === "0.5" && y === "0.5") return { kind: "draw", forfeit: forfeit };
  if (x === "0" && y === "0") return { kind: "noFault", forfeit: forfeit };
  return { kind: null, forfeit: false };
}

/* Writes a result in its standard form: 1-0, 0-1, 0.5-0.5, 1F-0F, 0F-1F or 0F-0F. Empty text if it is not a result. */
function normalizeResult(r) {
  var k = readResult(r);
  if (k.kind === "win") return k.forfeit ? "1F-0F" : "1-0";
  if (k.kind === "loss") return k.forfeit ? "0F-1F" : "0-1";
  if (k.kind === "draw") return "0.5-0.5";
  if (k.kind === "noFault") return "0F-0F";
  return "";
}

/* ---------- rendering ---------- */
/* A small coloured label ("Immune", "Bye requested", ...). cls picks the colour. */
function chip(text, cls) { return h("span", { class: "chip " + (cls || "") }, text); }

/* An "Are you sure?" box with a yes button (red when danger is true) and Back. Back closes it by clearing confirmKey. */
function confirmBox(text, yesLabel, onYes, danger) {
  return h("div", { class: "confirm-note" },
    h("span", { text: text }),
    h("div", { class: "row" },
      h("button", { class: danger ? "danger" : "", onclick: onYes, disabled: busy }, yesLabel),
      h("button", { class: "ghost", onclick: function () { ask(null); } }, "Back")));
}

var SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

var MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

/* "dark" or "light": the theme in use, from the viewer's own choice or else their device setting. */
function themeNow() {
  var t = document.documentElement.getAttribute("data-theme");
  if (t === "dark" || t === "light") return t;
  try { return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch (e) { return "light"; }
}

/* Applies and remembers the viewer's theme choice ("dark" or "light"). */
function setTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  try { localStorage.setItem("chess-ladder-theme", t); } catch (e) {}
  render();
}

try { var savedTheme = localStorage.getItem("chess-ladder-theme"); if (savedTheme === "dark" || savedTheme === "light") document.documentElement.setAttribute("data-theme", savedTheme); } catch (e) {}

/* The sun and moon buttons in the header. */
function themeToggle() {
  var cur = themeNow();
  function btn(mode, svg, label) {
    var b = h("button", { type: "button", "aria-label": label, title: label, "aria-pressed": String(cur === mode), onclick: function () { setTheme(mode); } });
    b.innerHTML = svg;
    return b;
  }
  return h("div", { class: "theme", role: "group", "aria-label": "Colour theme" }, btn("light", SUN, "Light mode"), btn("dark", MOON, "Dark mode"));
}

/* Switches a moderator between the Moderator and Player views (see the state block for how the two flags work). */
function setView(v) {
  viewAs = v; viewingAsModerator = isModerator && v !== "player"; confirmKey = null;
  PLATFORM.afterViewChange();
  if (!viewingAsModerator && currentTab === "org" && PAGE !== "moderator") currentTab = "ladder";
  if (PAGE !== "all") { try { sessionStorage.setItem("chess-ladder-view", v); } catch (e) {} }
  render();
}

/* The Moderator/Player buttons in the header. Only real moderators get them. */
function viewToggle() {
  if (!isModerator) return null;
  function btn(v, label) { return h("button", { type: "button", "aria-pressed": String(viewAs === v), title: "View the site as " + (v === "mod" ? "a moderator" : "a player"), onclick: function () { setView(v); } }, label); }
  return h("div", { class: "view-toggle", role: "group", "aria-label": "View the site as" }, btn("mod", "Moderator"), btn("player", "Player"));
}

/* The header: title, round number, view and theme buttons, and the links. */
function masthead() {
  return h("header", { class: "masthead" },
    h("div", { class: "board-strip", "aria-hidden": "true" }),
    h("div", { class: "title-row" },
      h("h1", { text: "4545 Ladder" }),
      ladder ? h("span", { class: "round-pill num", text: "Round " + round() }) : null,
      h("div", { class: "header-tools" }, viewToggle(), themeToggle())),
    h("p", { class: "small" }, "This is a side-league for the Lichess4545 community. Find more information at ", h("a", { href: "https://www.lichess4545.com", target: "_blank", rel: "noopener" }, "https://www.lichess4545.com"), "."),
    h("p", { class: "small" }, "Ladder rules can be found ", h("a", { href: "https://docs.google.com/document/d/1991lFK5vCeomHYMPDub8e4a73sJQw5sCp8BLpcbJnxU/edit?usp=sharing", target: "_blank", rel: "noopener" }, "here"), ".")
  );
}

/* ---------- inactivity ---------- */
/* A round has no activity for a player who issued no challenge in it and did not play a game in the round before.
   Three such rounds in a row: inactive. Each further round: strike 1, strike 2 (each lowers them one rank). The round after: removed. */
function actIdx() {
  if (actCache) return actCache;
  var byRound = {}, played = {}, chal = {};
  pairingsDocs.forEach(function (doc) {
    var pl = new Set(), ch = new Set();
    (doc.pairs || []).forEach(function (g) { pl.add(g.blackId); pl.add(g.whiteId); ch.add(gameChallengerId(g)); });
    (doc.challengers || []).forEach(function (id) { ch.add(id); });
    byRound[doc.round] = doc; played[doc.round] = pl; chal[doc.round] = ch;
  });
  var bye = {};
  byesAndRevocations.forEach(function (m) { if (m.type === "bye") (bye[m.round] = bye[m.round] || new Set()).add(m.playerId); });
  pairingsDocs.forEach(function (doc) { (doc.byes || []).forEach(function (id) { (bye[doc.round] = bye[doc.round] || new Set()).add(id); }); });
  actCache = { byRound: byRound, played: played, chal: chal, bye: bye };
  return actCache;
}

function inactiveStreak(id, throughR, curCh) {
  var X = actIdx(), n = 0, hadBye = false;
  for (var R = throughR; R >= 1; R--) {
    var doc = X.byRound[R];
    if (!doc && !(curCh && R === throughR)) break;
    var st = doc && doc.start;
    if (st && st[id] == null) break;
    var ch = (curCh && R === throughR && curCh.has(id)) || (X.chal[R] && X.chal[R].has(id));
    var pl = X.played[R] && X.played[R].has(id);
    if (ch || pl) break;
    n++;
    if (X.bye[R] && X.bye[R].has(id)) hadBye = true;
  }
  return hadBye ? Math.max(0, n - 1) : n;
}

/* Rounds without activity up to the last finished round. */
function standingStreak(id) {
  var X = actIdx();
  return inactiveStreak(id, round() - 1, null);
}

function currentChallengers(d) { return new Set(d.challenges.map(function (c) { return c.challengerId; })); }

function inactiveLabel(S) { return S >= 4 ? "Inactive, strike " + Math.min(2, S - 3) : "Inactive"; }

/* Podium Stats data: one row per player who has spent at least one round at #1, #2 or #3, counted from the ladder at the start of
   each round (the current round included, round 1 excluded because it is only the starting order). Each row is
     { id, name, roundsOnPodium: { 1: [rounds at #1], 2: [...], 3: [...] }, roundsOnPodiumCounts: [n at #1, n at #2, n at #3], total, onLadder }
   Sorted by total, then more #1s, then more #2s, then more #3s, then name. Players who have left the ladder are included (onLadder false). */
function podiumTotals() {
  var byId = {}, starts = ranksAtRoundStart();
  Object.keys(starts).map(Number).sort(function (a, b) { return a - b; }).forEach(function (R) {
    if (R < 2) return;
    var st = starts[R];
    Object.keys(st).forEach(function (id) {
      var e = byId[id] || (byId[id] = { id: id, name: knownPlayerName(id) || id, roundsOnPodium: { 1: [], 2: [], 3: [] }, onLadder: false });
      if (st[id] >= 1 && st[id] <= 3) e.roundsOnPodium[st[id]].push(R);
    });
  });
  players().forEach(function (p) { if (byId[p.id]) byId[p.id].onLadder = true; });
  var rows = Object.keys(byId).map(function (id) {
    var e = byId[id];
    e.roundsOnPodiumCounts = [e.roundsOnPodium[1].length, e.roundsOnPodium[2].length, e.roundsOnPodium[3].length];
    e.total = e.roundsOnPodiumCounts[0] + e.roundsOnPodiumCounts[1] + e.roundsOnPodiumCounts[2];
    return e;
  });
  rows = rows.filter(function (e) { return e.total > 0; });
  var c = function (e, k) { return e.roundsOnPodiumCounts[k]; };
  rows.sort(function (a, b) { return b.total - a.total || c(b, 0) - c(a, 0) || c(b, 1) - c(a, 1) || c(b, 2) - c(a, 2) || a.name.localeCompare(b.name); });
  return rows;
}

/* Biggest Jump data: one row per player who has ever climbed, with their biggest climb between the ladders at the start of two
   consecutive rounds (round 1 to round 2 counts). Each row is { id, name, jumpDistance, fromRound, fromRank, toRank, onLadder }, where the
   climb is from the start of fromRound to the start of the next round. Ties go to the earlier round. Sorted by jumpDistance, then earlier round, then name. */
function biggestJumps() {
  var starts = ranksAtRoundStart(), best = {};
  Object.keys(starts).map(Number).forEach(function (R) {
    if (!starts[R + 1]) return;
    Object.keys(starts[R]).forEach(function (id) {
      var toRank = starts[R + 1][id];
      if (toRank == null) return;
      var distance = starts[R][id] - toRank;
      if (distance > 0 && (!best[id] || distance > best[id].jumpDistance || (distance === best[id].jumpDistance && R < best[id].fromRound)))
        best[id] = { id: id, name: knownPlayerName(id) || id, jumpDistance: distance, fromRound: R, fromRank: starts[R][id], toRank: toRank, onLadder: false };
    });
  });
  players().forEach(function (p) { if (best[p.id]) best[p.id].onLadder = true; });
  return Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return b.jumpDistance - a.jumpDistance || a.fromRound - b.fromRound || a.name.localeCompare(b.name); });
}

/* Who challenged whom in a saved game. Games saved with colours chosen by the balancing rules carry challengerId, targetId and their names and ranks;
   older games (and games typed in or imported) have the challenger as White, so they fall back to whiteId and blackId. */
function gameChallengerId(g) { return g.challengerId || g.whiteId; }
function gameTargetId(g) { return g.targetId || g.blackId; }
function gameChallengerName(g) { return g.challengerId ? g.challengerName : g.whiteName; }
function gameTargetName(g) { return g.targetId ? g.targetName : g.blackName; }
function gameChallengerRank(g) { return g.challengerId ? g.challengerRank : g.whiteRank; }
function gameTargetRank(g) { return g.targetId ? g.targetRank : g.blackRank; }

/* How a saved game went for the challenger: "win", "loss", "draw", "noFault", or null when there is no result. A result of 1-0 means White won,
   so whether that is a win for the challenger depends on who had White. */
function challengerOutcome(g) {
  var k = readResult(g.result).kind;
  if (k !== "win" && k !== "loss") return k || null;
  var challengerIsWhite = gameChallengerId(g) === g.whiteId;
  return (k === "win") === challengerIsWhite ? "win" : "loss";
}

/* Every game a player has been in, oldest round first, as { round, white, opp, oppName, res, forfeit, link }. res is W, L, D (draw), N (no-fault forfeit) or null (no result yet). */
function gamesOfPlayer(id) {
  var out = [];
  pairingsDocs.slice().sort(function (a, b) { return a.round - b.round; }).forEach(function (doc) {
    (doc.pairs || []).forEach(function (g) {
      if (g.blackId !== id && g.whiteId !== id) return;
      var white = g.whiteId === id, k = readResult(g.result), res = null;
      if (k.kind === "win") res = white ? "W" : "L";
      else if (k.kind === "loss") res = white ? "L" : "W";
      else if (k.kind === "draw") res = "D";
      else if (k.kind === "noFault") res = "N";
      out.push({ round: doc.round, white: white, opp: white ? g.blackId : g.whiteId, oppName: white ? g.blackName : g.whiteName, res: res, forfeit: k.forfeit, link: g.link || "" });
    });
  });
  return out;
}

/* A player's record worked out from their games: wins, draws and losses (overall, as White and as Black), the longest and current win streaks (and the rounds of each longest run),
   the opponent played and beaten most, and how many rounds they have played. Games with no result yet are left out. */
function profileRecordSummary(games) {
  var decidedGames = games.filter(function (g) { return g.res === "W" || g.res === "D" || g.res === "L"; });
  var recordOf = function (list) {
    return { w: list.filter(function (g) { return g.res === "W"; }).length, d: list.filter(function (g) { return g.res === "D"; }).length, l: list.filter(function (g) { return g.res === "L"; }).length };
  };
  var streak = 0, bestStreak = 0, run = [], bestStreakRuns = [];
  var closeRun = function () { if (run.length && run.length === bestStreak) bestStreakRuns.push(run); run = []; };
  decidedGames.forEach(function (g) {
    if (g.res === "W") { streak++; run.push(g.round); if (streak > bestStreak) { bestStreak = streak; bestStreakRuns = []; } } else { closeRun(); streak = 0; }
  });
  closeRun();
  var mostOften = function (list) {
    var byOpponent = {};
    list.forEach(function (g) { var o = byOpponent[g.opp] || (byOpponent[g.opp] = { id: g.opp, name: g.oppName, n: 0, last: 0 }); o.n++; o.last = g.round; });
    return Object.keys(byOpponent).map(function (k) { return byOpponent[k]; }).sort(function (a, b) { return b.n - a.n || b.last - a.last; })[0] || null;
  };
  return {
    decided: decidedGames.length,
    total: recordOf(decidedGames),
    asWhite: recordOf(decidedGames.filter(function (g) { return g.white; })),
    asBlack: recordOf(decidedGames.filter(function (g) { return !g.white; })),
    bestStreak: bestStreak,
    bestStreakRuns: bestStreakRuns,
    currentStreak: streak,
    mostPlayed: mostOften(decidedGames),
    mostBeaten: mostOften(decidedGames.filter(function (g) { return g.res === "W"; })),
    roundsPlayed: decidedGames.filter(function (g) { return !g.forfeit || g.res === "W"; }).length
  };
}

/* ---------- cards ---------- */
/* How many rounds a yellow card lasts unless the moderator changes it (Moderator Tools, Yellow and Red Cards). */
var DEFAULT_YELLOW_CARD_ROUNDS = 6;

/* How many rounds a yellow card lasts now: the saved setting, or the default. */
function yellowCardRounds() {
  var n = ladder ? Math.floor(Number(ladder.yellowCardRounds)) : NaN;
  return n >= 1 ? n : DEFAULT_YELLOW_CARD_ROUNDS;
}

/* The round a yellow card falls off in. A card earned in round 20 covers the next yellowCardRounds() rounds, then falls off. */
function yellowCardFallsOffRound(card) { return (card.round || 0) + yellowCardRounds() + 1; }

/* True for a yellow card that has fallen off by the given round (the current round if none is given). Red cards never expire. */
function yellowCardIsDue(card, forRound) { return card.type !== "red" && (forRound == null ? round() : forRound) >= yellowCardFallsOffRound(card); }

/* Turns a Lichess username into the id used for that player everywhere (lower case letters, digits and hyphens). */
function playerIdFromUsername(n) { return String(n).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "player"; }

/* ---------- pages ---------- */
/* PAGE says which page is open. The page sets it before any script loads:
     "all"        the Claude artifact: every tab in one page (addresses look like #profile-<id> and #round-<n>)
     "index"      the GitHub site's main page: Issue Challenges or Current Pairings, Stats (#stats, #stats-podium, #stats-jump), Past Rounds (#round-<n>)
     "profile"    Player Profiles, at profile.html#<player id or Lichess username>
     "moderator"  Moderator Tools, at moderator.html
   Each page loads only the script files for its own tabs, so a tab that lives on another page is a link to that page. */
var TAB_PAGE = { pairings: "index", ladder: "index", stats: "index", rounds: "index", me: "profile", org: "moderator" };
var PAGE_FILE = { index: "index.html", profile: "profile.html", moderator: "moderator.html" };
/* What each tab shows: tab key -> function (d, curSaved) that returns a list of elements. Every page's script files register the tabs they carry.
   "profile" is an open player's profile (it is not a tab of its own). */
var TAB_VIEWS = {};
function tabIsOnThisPage(key) { return PAGE === "all" || TAB_PAGE[key] === PAGE; }
/* The address of a tab that lives on another page (the "all" page never needs this). */
function tabUrl(key) {
  if (key === "me") return PAGE_FILE.profile + (indexOf(playingAsId) >= 0 ? "#" + playingAsId : "");
  if (key === "org") return PAGE_FILE.moderator;
  return PAGE_FILE.index + "#" + key;
}
/* The elements for a tab or an open profile, or a link when that tab is on another page. */
function viewsFor(key, d, curSaved) {
  var view = TAB_VIEWS[key];
  if (view) return view(d, curSaved);
  return [h("section", { class: "panel" }, h("p", { class: "muted", text: "This part of the ladder is on its own page." }), h("a", { href: tabUrl(key) }, "Open it"))];
}
/* Switches to a tab, or goes to the page it lives on. */
function goToTab(key) {
  if (!tabIsOnThisPage(key)) { location.href = tabUrl(key); return; }
  if (profileId) { profileId = null; profileDraft = null; try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} }
  if (key === "me" && indexOf(playingAsId) >= 0) { currentTab = PAGE === "all" ? "ladder" : "me"; openProfile(playingAsId); return; }
  currentTab = key; render();
}

/* ---------- player profiles ---------- */
/* Where a player's profile is: #profile-<id> inside the artifact, #<id> on profile.html, profile.html#<id> from any other page. */
function profileHref(id) { return PAGE === "all" ? "#profile-" + id : PAGE === "profile" ? "#" + id : PAGE_FILE.profile + "#" + id; }
/* Where a round is: #round-<n> on the pages that have Past Rounds, index.html#round-<n> from the others. */
function roundHref(R) { return PAGE === "all" || PAGE === "index" ? "#round-" + R : PAGE_FILE.index + "#round-" + R; }
/* The player id in the page address, or null. On profile.html a Lichess username is accepted too (any capitals, underscores). */
function profileIdFromHash() {
  if (PAGE === "profile") {
    var raw = ""; try { raw = decodeURIComponent((location.hash || "").slice(1)); } catch (e) { raw = (location.hash || "").slice(1); }
    return raw.trim() ? playerIdFromUsername(raw) : null;
  }
  if (PAGE !== "all") return null;
  var m = /^#profile-([a-z0-9-]+)$/.exec(location.hash || ""); return m ? m[1] : null;
}

/* Opens a player's profile page and puts it in the address bar. */
function openProfile(id) {
  if (PAGE === "index" || PAGE === "moderator") { location.href = profileHref(id); return; }
  profileId = id; profileDraft = null; confirmKey = null;
  try { location.hash = PAGE === "profile" ? id : "profile-" + id; } catch (e) {}
  render();
  try { window.scrollTo(0, 0); } catch (e) {}
}

/* The round number in the page address (#round-<n>), or null. */
function roundFromHash() { if (PAGE !== "all" && PAGE !== "index") return null; var m = /^#round-(\d+)$/.exec(location.hash || ""); return m ? Number(m[1]) : null; }
/* Page-address readers, one per tab that has its own hashes. Each takes the hash (such as "#stats-jump") and returns { tab, sub, apply } (apply is optional: it sets any more state the link names), or null when
   the hash is not one of its own. stats.js and moderator.js register theirs; tabTargetFromHash asks each in turn. */
var HASH_READERS = [];

/* The tab (and subtab) named in the page address: index.html#pairings, #ladder and #rounds, plus whatever the registered readers recognise. */
function tabTargetFromHash() {
  var hash = location.hash || "";
  if (PAGE === "index") { var m = /^#(pairings|ladder|rounds)$/.exec(hash); if (m) return { tab: m[1], sub: null }; }
  for (var i = 0; i < HASH_READERS.length; i++) { var t = HASH_READERS[i](hash); if (t) return t; }
  return null;
}

/* Applies the tab named in the page address. Returns false when the address names none. */
function applyTabTarget() {
  var t = tabTargetFromHash(); if (!t) return false;
  currentTab = t.tab; if (t.sub) subtabNow[t.tab] = t.sub;
  if (t.apply) t.apply();
  return true;
}

/* ---------- subtabs ---------- */
/* The subtab showing under a tab: the one picked, or fallback (default: the first) when none is picked or the pick is not in list ([[key, title], ...]). */
function currentSubtab(tab, list, fallback) {
  var k = subtabNow[tab];
  return list.some(function (x) { return x[0] === k; }) ? k : (fallback || list[0][0]);
}

/* Picks a subtab, puts its link in the page address and redraws. */
function pickSubtab(tab, key, hash) {
  subtabNow[tab] = key;
  try { location.hash = hash.slice(1); } catch (e) {}
  render();
}

/* A row of subtab links for a tab; hashFor(key) gives each one's link. */
function subtabControl(tab, list, cur, hashFor, label) {
  return h("div", { class: "subtabs", role: "tablist", "aria-label": label }, list.map(function (x) {
    return h("a", { role: "tab", href: hashFor(x[0]), "aria-selected": String(x[0] === cur), onclick: function (e) { e.preventDefault(); pickSubtab(tab, x[0], hashFor(x[0])); } }, x[1]);
  }));
}

/* Opens the Past Rounds tab on one round. */
function openRound(R) {
  if (PAGE === "profile" || PAGE === "moderator") { location.href = roundHref(R); return; }
  profileId = null; profileDraft = null; currentTab = "rounds"; pastRoundPick = R;
  try { location.hash = "round-" + R; } catch (e) {}
  render();
  try { window.scrollTo(0, 0); } catch (e) {}
}

/* Every player id we have ever seen, with a name: { id: name }. It is built once and reused until the ladder, the saved rounds or the cards
   change (those lists are replaced whenever the database changes). Where several sources know a player, the best name wins:
   the ladder, then the name saved in a past game, then a card, and last the bare id from a round's starting order. */
function knownNames() {
  var c = knownNamesCache;
  if (c && c.ladder === ladder && c.pairings === pairingsDocs && c.cards === cardDocs && c.profiles === profileDocs) return c.names;
  var names = Object.create(null), seenCard = {};
  pairingsDocs.forEach(function (doc) { Object.keys(doc.start || {}).forEach(function (id) { if (doc.start[id] != null) names[id] = id; }); });
  cardDocs.forEach(function (k) { if (k.name && k.playerId && !seenCard[k.playerId]) { seenCard[k.playerId] = 1; names[k.playerId] = k.name; } });
  pairingsDocs.forEach(function (doc) {
    (doc.pairs || []).forEach(function (g) { if (g.blackId && g.blackName) names[g.blackId] = g.blackName; if (g.whiteId && g.whiteName) names[g.whiteId] = g.whiteName; });
  });
  /* A profile can carry the name of a player who is not in any game or on the ladder (a withdrawn player from the starting workbook). */
  profileDocs.forEach(function (p) { if (p.name && (!names[p.id] || names[p.id] === p.id)) names[p.id] = p.name; });
  players().forEach(function (q) { names[q.id] = q.name; });
  knownNamesCache = { ladder: ladder, pairings: pairingsDocs, cards: cardDocs, profiles: profileDocs, names: names };
  return names;
}

/* A player's name from the ladder, any past game, a card, or a round's starting order; null if never seen. */
function knownPlayerName(id) { return knownNames()[id] || null; }

/* Every player who has a profile page, sorted by name, as { id, name }. Used by the search box and the export. */
function knownPlayers() {
  var names = knownNames();
  return Object.keys(names).map(function (id) { return { id: id, name: String(names[id]) }; })
    .sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0; });
}

/* "Round N" as a link to that round in Past Rounds, or to Current Pairings for the round in progress. cls and title are optional. */
function roundLink(R, cls, title) {
  if (R === round()) return h("a", { class: cls || "name-link", href: PAGE === "all" ? "#" : tabUrl("pairings"), title: title ? "View Current Pairings" : null, onclick: function (e) { e.preventDefault(); goToTab("pairings"); } }, "Round " + R);
  return h("a", { class: cls || "name-link", href: roundHref(R), title: title || null, onclick: function (e) { e.preventDefault(); openRound(R); } }, "Round " + R);
}

/* A player's name as a link to their profile (plain text if they have no profile yet). */
function profileLink(id, label) {
  if (!knownPlayerName(id)) return h("span", { text: label });
  return h("a", { class: "name-link", href: profileHref(id), title: "View profile", onclick: function (e) { e.preventDefault(); e.stopPropagation(); openProfile(id); } }, label);
}

/* A player's saved profile record (availability, time control, join date), or null. */
function savedProfile(id) { return profileDocs.find(function (x) { return x.id === id; }) || null; }

/* The ladder at the start of every round as { round: { playerId: rank } }, including the current round. */
function ranksAtRoundStart() {
  var starts = {};
  pairingsDocs.forEach(function (doc) { if (doc.start && Object.keys(doc.start).length) starts[doc.round] = doc.start; });
  if (!starts[round()]) starts[round()] = currentRanks();
  return starts;
}

/* n out of d as a whole-number percentage, or "n/a" when d is 0. */
function percentText(n, d) { return d ? Math.round(100 * n / d) + "%" : "n/a"; }

/* Default contact deadline: 20:00 UTC on the first Monday after challenges close. Default finish: 10:00 UTC a week later. Moderators can override both. */
function defaultGameDeadlines() {
  var c = challengeCutoffTime(); if (!c) return null;
  var d = new Date(c), add = (8 - d.getUTCDay()) % 7 || 7;
  var mon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + add);
  return { contact: mon + 20 * 36e5, finish: mon + 7 * 864e5 + 10 * 36e5 };
}

/* The deadlines in effect: the saved ones, or the defaults where none is saved. Also returns the defaults. */
function gameDeadlines() {
  var defaults = defaultGameDeadlines();
  var ct = ladder && ladder.contactBy || (defaults && defaults.contact) || null, fn = ladder && ladder.finishBy || (defaults && defaults.finish) || null;
  return { contact: ct, finish: fn, defaults: defaults };
}

/* Formats a time as "20:00 UTC Monday 2026-11-30". */
function formatUtcTime(ms) {
  var iso = new Date(ms).toISOString();
  return iso.slice(11, 16) + " UTC " + ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(ms).getUTCDay()] + " " + iso.slice(0, 10);
}

/* The message that replaces the page while it can't show the ladder (no link, no access, loading, or no ladder yet).
   Returns null when the ladder is ready to show. */
function statusMessageView() {
  if (dbMissing) return h("section", { class: "panel empty" }, h("h2", { text: PLATFORM.text.dbMissingTitle }),
    h("p", { class: "muted", text: PLATFORM.text.dbMissingBody }));
  if (loadError) return h("section", { class: "panel empty" }, h("h2", { text: "The ladder can't be loaded" }),
    h("p", { class: "muted", text: PLATFORM.text.loadErrorBody }));
  if (!dataLoaded.ladder) return h("section", { class: "panel empty" }, h("h2", { text: "Loading the ladder" }),
    h("p", { class: "muted", text: loadingIsSlow ? "This is taking longer than usual. The ladder may be out of date until the connection recovers." : "One moment." }));
  if (!ladder) return h("section", { class: "panel empty" }, h("h2", { text: "No ladder yet" }),
    h("p", { class: "muted", text: viewingAsModerator ? "Import your starting ladder under Starting Workbook below to begin." : "The moderator hasn't loaded the ladder yet. Check back soon." }));
  return null;
}

/* The list of tabs as [key, label, hiddenFromPlayers]. Players see the first one of Current Pairings / Issue Challenges;
   moderators see both, with the one players can't see right now greyed out, plus Moderator Tools. */
function tabDefinitions(curSaved) {
  var defs = [curSaved ? ["pairings", "Current Pairings"] : ["ladder", "Issue Challenges"], ["me", "Player Profiles"], ["stats", "Stats"], ["rounds", "Past Rounds"]];
  if (viewingAsModerator) {
    defs.splice(curSaved ? 1 : 0, 0, curSaved ? ["ladder", "Issue Challenges", true] : ["pairings", "Current Pairings", true]);
    defs.push(["org", "Moderator Tools"]);
  }
  return defs;
}

/* The content under the tab bar for whichever tab (or open profile) is showing. */
function currentTabContent(d, curSaved, viewingProfile) {
  return viewsFor(viewingProfile ? "profile" : currentTab, d, curSaved);
}

/* Redraws the whole page from the current data. Called after every database change and every click that changes what is shown.
   While someone is typing it only sets redrawPending, and the redraw happens when they leave the box. */
function render() {
  if (userIsTyping) { redrawPending = true; return; }
  redrawPending = false;
  actCache = null; earnedImmunityCache = null;
  PLATFORM.beforeRender(); askedTab = null;
  clearTimeout(cutoffTimer);
  if (challengeCutoffTime() && Date.now() < challengeCutoffTime() && challengeCutoffTime() - Date.now() < 2147000000) cutoffTimer = setTimeout(render, challengeCutoffTime() - Date.now() + 500);
  var d = challengeState();
  var kids = [masthead()];
  var accountPart = dbMissing ? null : PLATFORM.accountBar(); if (accountPart) kids.push(accountPart);
  if (warningNotice) kids.push(h("p", { class: "small warn-text", role: "alert", text: warningNotice }));

  var status = statusMessageView();
  if (status) {
    kids.push(status);
    /* A moderator with no ladder yet still needs the tools to load one. */
    if (viewingAsModerator && !dbMissing && !loadError && dataLoaded.ladder && !ladder) viewsFor("org", d, null).forEach(function (el) { kids.push(el); });
  } else {
    var viewingProfile = !!(profileId && knownPlayerName(profileId));
    var curSaved = pairingsDocs.find(function (x) { return x.round === round() && (x.pairs || []).length; });
    var tabDefs = tabDefinitions(curSaved);
    var playerTab = tabDefs[0][0];
    tabIsAutomatic = currentTab == null;
    /* A tab asked for that isn't offered right now (such as the greyed-out Issue Challenges, before the page has found out you are a moderator) shows the players' tab
       for this draw only; the request is kept, so it takes effect once the tab is offered. */
    askedTab = currentTab;
    if (tabIsAutomatic || (!tabDefs.some(function (t) { return t[0] === currentTab; }) && !(PAGE === "moderator" && currentTab === "org"))) currentTab = playerTab;
    else askedTab = null;
    kids.push(PLATFORM.playingAsBar());
    kids.push(h("div", { class: "tabs", role: "tablist" }, tabDefs.map(function (t) {
      return h("button", { role: "tab", class: t[2] ? "tab-hidden" : "", title: t[2] ? "Players can't see this tab right now." : null, "aria-selected": String(viewingProfile ? (t[0] === "me" && profileId === playingAsId) : currentTab === t[0]), onclick: function () { goToTab(t[0]); } }, t[1]);
    })));
    currentTabContent(d, curSaved, viewingProfile).forEach(function (el) { kids.push(el); });
  }
  appEl.replaceChildren.apply(appEl, kids);
  if (tabIsAutomatic) currentTab = null; else if (askedTab) currentTab = askedTab;
}

appEl.addEventListener("focusin", function (e) { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "checkbox") userIsTyping = true; });

appEl.addEventListener("focusout", function () { userIsTyping = false; if (redrawPending) setTimeout(render, 0); });

/* ---------- connect ---------- */
/* Watches one database collection: each change replaces the matching list through assign(rows), then redraws. */
function subscribeToCollection(col, assign) {
  return db.collection(col).onSnapshot(function (snap) {
    assign(snap.docs.map(function (s) { return Object.assign({ id: s.id }, s.data()); }));
    render();
  }, function (e) { loadError = e; render(); });
}
