/* moderator.js - Moderator Tools: pairings, results, cards, inactivity, players, import, export and restore. */
"use strict";

/* Where the workbook's ladder tab is, for the import messages. */
var LADDER_TAB = { name: "LADDER", label: "the LADDER tab of the workbook" };

/* Hover text for an input box: the time typed there, shown in the viewer's time zone (nothing if it is empty or invalid). */
function inputLocalTimeTip(v) { var t = parseUtcTime(v); return t.status === "ok" ? localTimeTip(t.time) : null; }

/* Turns a time (milliseconds) into the "YYYY-MM-DD HH:MM" text shown in an input box. Empty if there is no time. */
function utcTimeToInputText(ms) { return ms ? new Date(ms).toISOString().slice(0, 16).replace("T", " ") : ""; }

/* Reads "YYYY-MM-DD HH:MM" as a UTC time in milliseconds. Returns { status: "empty" } for empty text, { status: "invalid" } for anything that is not a real time, and { status: "ok", time } otherwise. */
function parseUtcTime(v) {
  v = String(v || "").trim(); if (!v) return { status: "empty" };
  var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(v); if (!m) return { status: "invalid" };
  var hh = Number(m[4]), mm = Number(m[5]); if (hh > 23 || mm > 59) return { status: "invalid" };
  var t = Date.parse(m[1] + "-" + m[2] + "-" + m[3] + "T" + (hh < 10 ? "0" : "") + hh + ":" + m[5] + ":00Z");
  return isFinite(t) ? { status: "ok", time: t } : { status: "invalid" };
}

/* Default challenge cutoff: the next Friday at 20:00 UTC. */
function defaultChallengeCutoff() {
  var n = new Date(), t = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 20);
  t += ((5 - n.getUTCDay() + 7) % 7) * 864e5;
  if (t <= Date.now()) t += 7 * 864e5;
  return t;
}

/* The cutoff text box shown when starting the next round. Empty means use the default. */
function nextRoundCutoffField() {
  return h("label", { class: "field", for: "next-cutoff" }, "Challenge cutoff for round " + (round() + 1) + " (UTC, 24-hour, YYYY-MM-DD HH:MM, leave empty to use the default, the next Friday at 20:00 UTC)",
    h("input", { id: "next-cutoff", type: "text", inputmode: "numeric", maxlength: "16", placeholder: "YYYY-MM-DD HH:MM", value: nextRoundCutoffDraft == null ? utcTimeToInputText(defaultChallengeCutoff()) : nextRoundCutoffDraft, style: "font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:9px 10px;max-width:100%", oninput: function (e) { nextRoundCutoffDraft = e.target.value; e.target.title = inputLocalTimeTip(e.target.value) || ""; }, title: inputLocalTimeTip(nextRoundCutoffDraft == null ? utcTimeToInputText(defaultChallengeCutoff()) : nextRoundCutoffDraft) }));
}

/* Saves the challenge reach (how many spots up a player may challenge). */
function saveChallengeReach() {
  var s = reachDraft || {};
  var mj = Math.max(1, Math.floor(Number(s.challengeReach)));
  if (!isFinite(mj)) { toast("Enter a whole number.", true); return; }
  act(function () { return db.doc("ladder/current").update({ challengeReach: mj }); }, "Rules saved.");
  reachDraft = null;
}

/* Saves the challenge cutoff typed in Moderator Tools. An empty box saves the default. */
function saveChallengeCutoff() {
  act(async function () {
    var parsed = parseUtcTime(cutoffDraft == null ? utcTimeToInputText(challengeCutoffTime() || defaultChallengeCutoff()) : cutoffDraft);
    if (parsed.status === "invalid") throw new Error("Enter the cutoff as YYYY-MM-DD HH:MM in 24-hour UTC time, for example 2026-11-30 18:00.");
    var t = parsed.status === "empty" ? defaultChallengeCutoff() : parsed.time;
    await db.doc("ladder/current").update({ cutoff: t });
    cutoffDraft = null;
  }, "Challenge cutoff saved.");
}

/* Moderator Tools box for the challenge cutoff, with the game deadlines editor below it. */
function challengeCutoffEditor() {
  var cur = challengeCutoffTime();
  return h("div", { class: "stack-tight" },
    h("p", { class: "small muted", text: (cur && Date.now() >= cur ? "Challenges Closed" : "Challenges Open") + ". Leave the cutoff field empty to use the default, 20:00 UTC on the next Friday (" + utcTimeToInputText(defaultChallengeCutoff()) + ")." }),
    h("div", { class: "row" },
      h("label", { class: "field", for: "cutoff-in" }, "Challenge cutoff (UTC, 24-hour, YYYY-MM-DD HH:MM)",
        h("input", { id: "cutoff-in", type: "text", inputmode: "numeric", maxlength: "16", placeholder: "YYYY-MM-DD HH:MM", value: cutoffDraft == null ? utcTimeToInputText(cur || defaultChallengeCutoff()) : cutoffDraft, style: "font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:9px 10px;max-width:100%", oninput: function (e) { cutoffDraft = e.target.value; e.target.title = inputLocalTimeTip(e.target.value) || ""; }, title: inputLocalTimeTip(cutoffDraft == null ? utcTimeToInputText(cur || defaultChallengeCutoff()) : cutoffDraft) })),
      h("button", { class: "ghost", disabled: busy, onclick: saveChallengeCutoff }, "Save")),
    gameDeadlinesEditor());
}

/* Moderator Tools boxes for the "contact opponent by" and "games finished by" deadlines. */
function gameDeadlinesEditor() {
  var dl = gameDeadlines(), st = "font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:9px 10px;max-width:100%";
  return h("div", { class: "stack-tight space-above" },
    h("p", { class: "small muted", text: "Scheduling deadlines shown on the Current Pairings tab. Leave a field empty to use the default (20:00 UTC on the Monday after the cutoff, and 10:00 UTC a week later)." }),
    h("div", { class: "row" },
      h("label", { class: "field", for: "contact-in" }, "Contact opponent by (UTC, 24-hour, YYYY-MM-DD HH:MM)",
        h("input", { id: "contact-in", type: "text", inputmode: "numeric", maxlength: "16", placeholder: dl.defaults ? utcTimeToInputText(dl.defaults.contact) : "YYYY-MM-DD HH:MM", value: contactByDraft == null ? utcTimeToInputText(ladder && ladder.contactBy) : contactByDraft, style: st, oninput: function (e) { contactByDraft = e.target.value; e.target.title = inputLocalTimeTip(e.target.value) || ""; }, title: inputLocalTimeTip((contactByDraft == null ? utcTimeToInputText(ladder && ladder.contactBy) : contactByDraft) || (dl.defaults ? utcTimeToInputText(dl.defaults.contact) : "")) })),
      h("button", { class: "ghost", disabled: busy, onclick: function () { saveGameDeadlines("contactBy"); } }, "Save")),
    h("div", { class: "row" },
      h("label", { class: "field", for: "finish-in" }, "Games finished by (UTC, 24-hour, YYYY-MM-DD HH:MM)",
        h("input", { id: "finish-in", type: "text", inputmode: "numeric", maxlength: "16", placeholder: dl.defaults ? utcTimeToInputText(dl.defaults.finish) : "YYYY-MM-DD HH:MM", value: finishByDraft == null ? utcTimeToInputText(ladder && ladder.finishBy) : finishByDraft, style: st, oninput: function (e) { finishByDraft = e.target.value; e.target.title = inputLocalTimeTip(e.target.value) || ""; }, title: inputLocalTimeTip((finishByDraft == null ? utcTimeToInputText(ladder && ladder.finishBy) : finishByDraft) || (dl.defaults ? utcTimeToInputText(dl.defaults.finish) : "")) })),
      h("button", { class: "ghost", disabled: busy, onclick: function () { saveGameDeadlines("finishBy"); } }, "Save")));
}

/* Saves one game deadline ("contactBy" or "finishBy"). An empty box goes back to the default. */
function saveGameDeadlines(key) {
  act(async function () {
    var raw = key === "contactBy" ? contactByDraft : finishByDraft;
    var parsed = parseUtcTime(raw == null ? utcTimeToInputText(ladder && ladder[key]) : raw);
    if (parsed.status === "invalid") throw new Error("Enter the deadline as YYYY-MM-DD HH:MM in 24-hour UTC time, for example 2026-11-30 20:00, or leave it empty.");
    var u = {}; u[key] = parsed.status === "ok" ? parsed.time : null;
    await db.doc("ladder/current").update(u);
    if (key === "contactBy") contactByDraft = null; else finishByDraft = null;
  }, "Deadline saved.");
}

/* True when this result must come with a game link: any win, loss or draw that is not a forfeit. */
function resultNeedsGameLink(res) { var k = readResult(res); return !k.forfeit && (k.kind === "win" || k.kind === "loss" || k.kind === "draw"); }

/* Lists the games in a round that still have no result, or need a game link. Used to block applying results and starting the next round. */
function gamesMissingInfo(sv) {
  var out = [];
  ((sv && sv.pairs) || []).forEach(function (g, i) {
    var lab = "Pairing " + (g.pairingNumber || i + 1) + " (" + g.whiteName + " vs " + g.blackName + ")";
    if (!readResult(g.result).kind) out.push(lab + " has no result");
    else if (resultNeedsGameLink(g.result) && !/^https:\/\//i.test(g.link || "")) out.push(lab + " needs a game link");
  });
  return out;
}

/* Button handler: checks the round can be closed, then asks for confirmation before starting the next round. */
function confirmStartNextRound() {
  var sv = pairingsDocs.find(function (x) { return x.round === round(); });
  var bad = gamesMissingInfo(sv);
  if (bad.length) { toast("Can't start the next round. " + bad.slice(0, 4).join("; ") + (bad.length > 4 ? "; and " + (bad.length - 4) + " more" : "") + ".", true); return; }
  if (sv && (sv.pairs || []).length && !sv.nextLadder) { toast("Save new standings first, so the new ladder is ready.", true); return; }
  ask("round");
}

/* moderator */
/* pairings */
function playerNameById(id) { var p = players()[indexOf(id)]; return p ? p.name : "Unknown player"; }

/* One text key for a pairing, the same whichever player is listed first. */
function pairingKey(a, b) { return a < b ? a + "|" + b : b + "|" + a; }

/* How many earlier rounds count as recent when the pairing tool avoids repeating a pairing. */
var RECENT_PAIRING_ROUNDS = 3;

/* Map of pairingKey -> the most recent round that pairing was played, looking back RECENT_PAIRING_ROUNDS rounds before this one. */
function recentPairingRounds() {
  var r = round(), map = new Map();
  pairingsDocs.forEach(function (doc) {
    if (doc.round < r && doc.round >= r - RECENT_PAIRING_ROUNDS) (doc.pairs || []).forEach(function (p) {
      var k = pairingKey(p.blackId, p.whiteId);
      if (!map.has(k) || doc.round > map.get(k)) map.set(k, doc.round);
    });
  });
  return map;
}

/* Builds one set of pairings from challengeData (see challengeState). forcedPairs is a list of {challengerId, targetId}
   pairs the moderator chose by hand; they are fixed first. bannedPairs are pairs that must not be made. Only requested
   challenges are paired automatically. Players who earned immunity (even if they waived it) are handled first, higher
   ranked first, then everyone else from the top of the ladder down. The pairs come back in order of the challenger's rank, the same order they are saved in. Returns {pairs, unpaired, byes, others, forced, banned}.
   Because earned-immunity players go first, a challenger never needs to hold back a target for their own challenge. */
function computePairings(challengeData, forcedPairs, bannedPairs) {
  forcedPairs = forcedPairs || []; bannedPairs = bannedPairs || [];
  var bannedKeys = new Set(bannedPairs.map(function (f) { return pairingKey(f.challengerId, f.targetId); }));
  var isBanned = function (x, y) { return bannedKeys.has(pairingKey(x, y)); };
  var ps = players(), jumpLimit = challengeReach(), recentRounds = recentPairingRounds();
  var lastOpponent = lastOpponentById();
  /* the same test as playedLastRoundTogether, using the map built once above */
  var blockedPair = function (x, y) { return lastOpponent[x] === y && lastOpponent[y] === x; };
  var rankIndexById = {};
  ps.forEach(function (p, i) { rankIndexById[p.id] = i; });
  var earnedImmune = function (id) { return hasImmunity(ps[rankIndexById[id]]); };
  var trueImmune = function (id) { return isImmune(ps[rankIndexById[id]], challengeData); };
  var isOnBye = function (id) { return challengeData.byeRequests.has(id); };
  var alreadyPaired = new Set(), pairs = [], unpaired = [];
  var makePairing = function (challengerId, targetId, source, choice) {
    return { targetId: targetId, challengerId: challengerId, targetName: ps[rankIndexById[targetId]].name, challengerName: ps[rankIndexById[challengerId]].name,
      targetRank: rankIndexById[targetId] + 1, challengerRank: rankIndexById[challengerId] + 1,
      source: source, choice: choice, repeatRound: recentRounds.get(pairingKey(challengerId, targetId)) || null };
  };
  var choicesByChallenger = new Map(), challengersByTarget = new Map();
  challengeData.challenges.slice().sort(function (x, y) {
    return (x.preference != null ? x.preference : 1e9) - (y.preference != null ? y.preference : 1e9) || (x.at || 0) - (y.at || 0);
  }).forEach(function (c) {
    if (rankIndexById[c.challengerId] == null || rankIndexById[c.targetId] == null) return;
    if (!choicesByChallenger.has(c.challengerId)) choicesByChallenger.set(c.challengerId, []);
    var l = choicesByChallenger.get(c.challengerId);
    if (l.indexOf(c.targetId) < 0) l.push(c.targetId);
    if (!challengersByTarget.has(c.targetId)) challengersByTarget.set(c.targetId, []);
    if (challengersByTarget.get(c.targetId).indexOf(c.challengerId) < 0) challengersByTarget.get(c.targetId).push(c.challengerId);
  });
  forcedPairs.forEach(function (f) {
    if (rankIndexById[f.challengerId] == null || rankIndexById[f.targetId] == null || f.challengerId === f.targetId || alreadyPaired.has(f.challengerId) || alreadyPaired.has(f.targetId)) return;
    alreadyPaired.add(f.challengerId); alreadyPaired.add(f.targetId);
    pairs.push(makePairing(f.challengerId, f.targetId, "manual", null));
  });
  var challengerOrder = Array.from(choicesByChallenger.keys()).filter(function (id) { return !isOnBye(id) && !alreadyPaired.has(id); });
  challengerOrder.sort(function (x, y) { return (earnedImmune(x) ? 0 : 1) - (earnedImmune(y) ? 0 : 1) || rankIndexById[x] - rankIndexById[y]; });
  /* a challenger can only challenge someone above them, within the jump limit (new players have no limit) */
  var canReach = function (challengerId, targetId) { return rankIndexById[targetId] < rankIndexById[challengerId] && (rankIndexById[challengerId] - rankIndexById[targetId] <= jumpLimit || isNewPlayer(challengerId)); };
  challengerOrder.forEach(function (challengerId) {
    if (alreadyPaired.has(challengerId)) return;
    var skipReasons = [], availableChoices = [];
    choicesByChallenger.get(challengerId).forEach(function (targetId) {
      var targetName = ps[rankIndexById[targetId]].name;
      if (!canReach(challengerId, targetId)) skipReasons.push(targetName + " is out of reach");
      else if (isBanned(challengerId, targetId)) skipReasons.push("the pairing with " + targetName + " was removed");
      else if (blockedPair(challengerId, targetId)) skipReasons.push("your last game was against " + targetName);
      else if (trueImmune(targetId)) skipReasons.push(targetName + " is immune");
      else if (isOnBye(targetId)) skipReasons.push(targetName + " is on a bye");
      else if (alreadyPaired.has(targetId)) skipReasons.push(targetName + " is already paired");
      else availableChoices.push(targetId);
    });
    var isRecentRepeat = function (targetId) { return recentRounds.has(pairingKey(challengerId, targetId)); };
    var freshChoices = availableChoices.filter(function (t) { return !isRecentRepeat(t); }), repeatChoices = availableChoices.filter(isRecentRepeat);
    var chosenTarget = freshChoices.length ? freshChoices[0] : repeatChoices.length ? repeatChoices[0] : null;
    if (chosenTarget) {
      alreadyPaired.add(challengerId); alreadyPaired.add(chosenTarget);
      pairs.push(makePairing(challengerId, chosenTarget, "challenge", choicesByChallenger.get(challengerId).indexOf(chosenTarget) + 1));
    } else {
      unpaired.push({ id: challengerId, name: ps[rankIndexById[challengerId]].name, rank: rankIndexById[challengerId] + 1, reasons: skipReasons.length ? skipReasons : ["no challenge could be matched"] });
    }
  });
  unpaired = unpaired.filter(function (u) { return !alreadyPaired.has(u.id); }).map(function (u) {
    u.choices = (choicesByChallenger.get(u.id) || []).map(playerNameById);
    u.by = (challengersByTarget.get(u.id) || []).map(playerNameById);
    return u;
  });
  pairs.sort(function (x, y) { return x.challengerRank - y.challengerRank; });
  var challengerIds = new Set(choicesByChallenger.keys());
  var byes = ps.filter(function (p) { return isOnBye(p.id); }).map(function (p) { return p.id; });
  var others = ps.filter(function (p) { return !alreadyPaired.has(p.id) && !isOnBye(p.id) && !challengerIds.has(p.id); }).map(function (p) { return p.id; });
  return { pairs: pairs, unpaired: unpaired, byes: byes, others: others, forced: forcedPairs, banned: bannedPairs };
}

/* Saves an attempt as this round's pairings, in order of the challenger's rank (the order computePairings already gives), with colours decided now
   (see withColors). A pair already saved for this round keeps its colours. This replaces any pairings already saved for the round. */
function savePairings(attempt) {
  var r = round();
  act(async function () {
    var before = pairingsDocs.find(function (x) { return x.round === r; });
    var sorted = attempt.res.pairs.slice().sort(function (x, y) { return x.challengerRank - y.challengerRank; });
    await db.doc("pairings/round-" + r).set({ round: r, savedAt: Date.now(), pairs: withColors(sorted, before && before.pairs, r), byes: attempt.res.byes, start: currentRanks() });
    pairingAttempts = []; confirmKey = null;
  }, "Pairings Attempt " + attempt.n + " saved for round " + r + ". The other sets were discarded.");
}

/* past rounds */

/* A spreadsheet cell as trimmed text (empty text if the cell is empty). */
function cellToText(v) { return String(v == null ? "" : v).trim(); }

/* ---------- starting workbook (uploaded .xlsx, laid out like the original sheet) ---------- */
var startingWorkbook = null; /* { name, wb }: the uploaded workbook once one is chosen. */

function workbookCellText(c) {
  if (!c) return "";
  var isDate = c.t === "d" || (c.t === "n" && c.z && window.XLSX && XLSX.SSF && XLSX.SSF.is_date && XLSX.SSF.is_date(c.z));
  if (isDate) {
    var d = c.t === "d" ? c.v : null, p = null;
    if (d) p = { d: d.getUTCDate(), m: d.getUTCMonth() + 1, y: d.getUTCFullYear() };
    else { var q = XLSX.SSF.parse_date_code(c.v); if (q) p = { d: q.d, m: q.m, y: q.y }; }
    if (p) return p.d + "/" + p.m + "/" + p.y;
  }
  return c.w != null ? String(c.w) : (c.v == null ? "" : String(c.v));
}

/* The tab names in the starting workbook. */
function workbookTabNames() {
  if (!startingWorkbook) throw new Error("Choose the Excel file first, under Starting Workbook.");
  return startingWorkbook.wb.SheetNames.slice();
}

/* Every row of one tab, as arrays of text. The tab name is matched ignoring capitals and spaces at the ends. */
function workbookRows(tabName) {
  var name = workbookTabNames().find(function (n) { return n.trim().toLowerCase() === String(tabName).trim().toLowerCase(); });
  if (!name) throw new Error("The workbook has no tab named " + tabName + ".");
  var ws = startingWorkbook.wb.Sheets[name], rows = [];
  if (ws && ws["!ref"]) {
    var rg = XLSX.utils.decode_range(ws["!ref"]);
    for (var r = rg.s.r; r <= rg.e.r; r++) {
      var row = [];
      for (var c = rg.s.c; c <= rg.e.c; c++) row.push(workbookCellText(ws[XLSX.utils.encode_cell({ r: r, c: c })]));
      rows.push(row);
    }
  }
  return rows;
}

/* Handles choosing the Excel file under Starting Workbook: opens it and keeps it in memory. Nothing is imported until an import button is pressed. */
function chooseStartingWorkbook(ev) {
  var f = ev.target.files && ev.target.files[0];
  if (!f) return;
  if (!window.XLSX) { toast("Excel files could not be opened here.", true); return; }
  var rd = new FileReader();
  rd.onload = function () {
    try { startingWorkbook = { name: f.name, wb: XLSX.read(rd.result, { type: "array", cellDates: true }) }; }
    catch (e) { startingWorkbook = null; toast("That file could not be opened as an Excel workbook.", true); }
    render();
  };
  rd.onerror = function () { toast("That file could not be read.", true); };
  rd.readAsArrayBuffer(f);
}

/* Where things sit on a Round tab of the starting workbook (column numbers start at 0, so 0 is column A):
     A pairing number | B challenger (White) | D challenged (Black) | E, F, G result and game link | J rank | K name (the starting ranks, from row 3 down). */
var ROUND_TAB = { pairing: 0, challenger: 1, challenged: 3, resultA: 4, resultB: 5, link: 6, startRank: 9, startName: 10, firstRankRow: 2, firstGameRow: 1 };

/* Reads the starting ranks on a Round tab as { playerId: rank }. */
function readStartingRanks(rows) {
  var out = {};
  for (var i = ROUND_TAB.firstRankRow; i < rows.length; i++) {
    var r = rows[i] || [], rk = cellToText(r[ROUND_TAB.startRank]), nm = cellToText(r[ROUND_TAB.startName]);
    if (/^\d+$/.test(rk) && nm) out[playerIdFromUsername(nm)] = Number(rk);
  }
  return out;
}

/* Reads the games on one Round tab. The result may be one cell ("1-0") or split over two ("1" and "0"). */
function readRoundTab(rows) {
  var ranks = readStartingRanks(rows), pairs = [];
  var isUrl = function (x) { return /^https:\/\//i.test(x); };
  for (var j = ROUND_TAB.firstGameRow; j < rows.length; j++) {
    var row = rows[j] || [], w = cellToText(row[ROUND_TAB.challenger]), b = cellToText(row[ROUND_TAB.challenged]);
    if (!w || !b) continue;
    var e = cellToText(row[ROUND_TAB.resultA]), f = cellToText(row[ROUND_TAB.resultB]), g = cellToText(row[ROUND_TAB.link]);
    var result = e, link = "";
    if (e && f && !isUrl(f) && !/[-–]/.test(e)) { result = e + "-" + f; link = isUrl(g) ? g : ""; }
    else link = isUrl(f) ? f : (isUrl(g) ? g : "");
    pairs.push({ blackId: playerIdFromUsername(b), whiteId: playerIdFromUsername(w), blackName: b, whiteName: w, blackRank: ranks[playerIdFromUsername(b)] || null, whiteRank: ranks[playerIdFromUsername(w)] || null,
      pairingNumber: cellToText(row[ROUND_TAB.pairing]), result: normalizeResult(result) || result, link: link, source: "workbook" });
  }
  return pairs;
}

/* Imports every "Round N" tab of the starting workbook as a past round. The newest tab with games is treated as the current round.
   Each saved round is marked source: "workbook" and each game source: "workbook". */
function importPastRoundsFromWorkbook() {
  act(async function () {
    var seen = {}, tabs = [];
    workbookTabNames().forEach(function (t) {
      var m = /^Round\s+(\d+)\b/i.exec(t.trim());
      if (m && !seen[m[1]]) { seen[m[1]] = 1; tabs.push({ n: Number(m[1]), title: t }); }
    });
    if (!tabs.length) throw new Error("No tabs named Round 1, Round 2 and so on were found.");
    tabs.sort(function (x, y) { return x.n - y.n; });
    var parsed = tabs.map(function (t) {
      var rows = workbookRows(t.title);
      return { n: t.n, title: t.title, pairs: readRoundTab(rows), start: readStartingRanks(rows) };
    });
    var last = parsed[parsed.length - 1];
    var current = last.pairs.length ? last.n + 1 : last.n;
    var saved = 0;
    for (var k = 0; k < parsed.length; k++) {
      var pr = parsed[k];
      if (!pr.pairs.length || pr.n >= current) continue;
      importProgress = "Saving round " + pr.n + "...";
      render();
      await db.doc("pairings/round-" + pr.n).set({ round: pr.n, source: "workbook", importedAt: Date.now(), sourceTab: pr.title, pairs: pr.pairs, start: pr.start });
      saved++;
    }
    if (ladder) await db.doc("ladder/current").update({ round: current });
    importProgress = "";
    toast("Saved " + saved + " past rounds. The current round is " + current + ".");
  }).then(function () { importProgress = ""; });
}

/* Saves a past round typed in by hand: one game per line, with a result and a game link. */
function savePastRoundByHand() {
  var n = Math.floor(Number(pastRoundDraft.round));
  if (!isFinite(n) || n < 1 || n >= round()) { toast("Enter a past round number from 1 to " + (round() - 1) + ".", true); return; }
  var pairs = [], bad = null;
  pastRoundDraft.text.split(/\r?\n/).forEach(function (raw, li) {
    if (bad || !raw.trim()) return;
    var line = raw, um = /https:\/\/\S+/i.exec(line), gameLink = um ? um[0].replace(/[,;]+$/, "") : "";
    if (um) line = line.replace(um[0], "");
    line = line.trim().replace(/[,\t\s]+$/, "");
    var w, bl, res;
    if (/\t|,/.test(line)) {
      var parts = line.split(/\t|,/).map(function (x) { return x.trim(); });
      w = parts[0]; bl = parts[1]; res = parts[2];
    } else {
      var sp = line.split(/\s+vs\.?\s+/i);
      w = sp[0] && sp[0].trim();
      var tail = (sp[1] || "").trim(), tm = /^(.*\S)\s+(\S+)$/.exec(tail);
      bl = tm ? tm[1] : tail; res = tm ? tm[2] : "";
    }
    var n = li + 1;
    if (!w || !bl) bad = "Line " + n + " needs a challenger and a challenged player.";
    else if (!res || !normalizeResult(res)) bad = "Line " + n + " needs a result such as 1-0, 0.5-0.5, 0-1, 1F-0F, 0F-1F or 0F-0F.";
    else if (!gameLink) bad = "Line " + n + " needs a game link starting with https://.";
    else pairs.push({ blackId: playerIdFromUsername(bl), whiteId: playerIdFromUsername(w), blackName: bl, whiteName: w, blackRank: null, whiteRank: null,
      pairingNumber: String(pairs.length + 1), result: normalizeResult(res), link: gameLink, source: "typed" });
  });
  if (bad) { toast(bad, true); return; }
  if (!pairs.length) { toast("Add at least one game, one per line.", true); return; }
  act(async function () {
    await db.doc("pairings/round-" + n).set({ round: n, source: "typed", importedAt: Date.now(), pairs: pairs });
    pastRoundDraft = { round: "", text: "" };
  }, "Round " + n + " saved with " + pairs.length + " games.");
}

/* results are written from White's side: 1-0 means White won */
var RESULT_OPTIONS = [
  ["", "No result yet"],
  ["1-0", "1-0  White wins"],
  ["0.5-0.5", "0.5-0.5  Draw"],
  ["0-1", "0-1  Black wins"],
  ["1F-0F", "1F-0F  White wins by forfeit"],
  ["0F-1F", "0F-1F  Black wins by forfeit"],
  ["0F-0F", "0F-0F  No-fault forfeit"]
];

/* The new ladder made by "Save new standings" is saved with the round's pairings as a list of player ids. */
function readNewLadder(sv) {
  var byId = {};
  players().forEach(function (p) { byId[p.id] = p; });
  var out = [], seen = {};
  (sv.nextLadder || []).forEach(function (id) { if (byId[id] && !seen[id]) { seen[id] = 1; out.push(Object.assign({}, byId[id])); } });
  players().forEach(function (p) { if (!seen[p.id]) out.push(Object.assign({}, p)); });
  return out;
}

/* Works out the ladder after this round's results and stores it on the round. The live ladder does not change until the next round is started. */
function saveNewStandings() {
  var sv = pairingsDocs.find(function (x) { return x.round === round(); });
  act(async function () {
    if (!sv) throw new Error("Save pairings for this round first.");
    var bad = gamesMissingInfo(sv);
    if (bad.length) throw new Error("Can't save new standings yet. " + bad.slice(0, 4).join("; ") + ".");
    await db.doc("pairings/round-" + round()).update({ nextLadder: ladderAfterResults(sv).map(function (p) { return p.id; }), appliedAt: Date.now() });
  }, "New standings saved. The live ladder will not change until the next round is started.");
}

/* Moderator Tools section: the saved games with results and links, manual re-pairing, the Save New Standings button and the preview of the new ladder. */
function pairingsAndResultsSection() {
  var saved = pairingsDocs.find(function (x) { return x.round === round(); });
  if (!saved) return h("p", { class: "small muted", text: "No pairings are saved for this round yet. Use Run Pairings, then save a set." });
  var pairs = saved.pairs || [];
  var kids = [pairs.length ? h("ol", { class: "feed spaced-feed" }, pairs.map(function (p, i) { return pairingRow(p, i, true); }))
      : h("p", { class: "muted", text: "No games in the saved pairings." }),
    pairs.length ? h("p", { class: "small muted", text: "Enter the game link first, then the result. Results of 1-0, 0-1 and 0.5-0.5 need a link. A result is written from White's side: 1-0 means White won." }) : null];
  if (saved.byes && saved.byes.length) kids.push(h("p", { class: "small muted", text: "On a bye: " + saved.byes.map(playerNameById).join(", ") + "." }));
  if (pairs.length) {
    var rp = manualRepairingSection(saved); if (rp) kids.push(rp);
    kids.push(h("div", { class: "row" }, h("button", { disabled: busy, onclick: saveNewStandings }, saved.nextLadder ? "Save new standings again" : "Save new standings")),
      h("p", { class: "small warn-text", text: "Saving new standings does not change the ladder yet. You will not see the change until the next round is started." }));
    if (saved.nextLadder) {
      var nl = readNewLadder(saved), moved = [];
      nl.forEach(function (p, i) { var was = indexOf(p.id); if (was !== i) moved.push(p.name + ": #" + (was + 1) + " to #" + (i + 1)); });
      kids.push(h("h3", { text: "New ladder" }));
      kids.push(h("p", { class: "small muted", text: moved.length ? moved.length + (moved.length === 1 ? " player moves." : " players move.") + " Start next round makes this the current ladder." : "No one moves. Start next round keeps the current order." }));
      kids.push(h("ol", { class: "feed", style: "padding:0;list-style:none" }, nl.map(function (p, i) {
        var was = indexOf(p.id), diff = was - i;
        return h("li", {}, h("div", { class: "matchup" }, h("span", { class: "num", text: "#" + (i + 1) + "  " }), h("b", { text: p.name })),
          h("span", { class: "meta num", text: diff > 0 ? "up " + diff : diff < 0 ? "down " + (-diff) : "no change" }));
      })));
    } else kids.push(h("p", { class: "small muted", text: "Save new standings once every game has a result (and a link where needed) to build the new ladder." }));
  }
  return h("div", { class: "stack" }, kids);
}

/* Saves one game's result. A result that needs a link is refused until the link is added. */
function saveGameResult(i, value) {
  var saved = pairingsDocs.find(function (x) { return x.round === round(); });
  if (!saved) return;
  act(async function () {
    var pairs = (saved.pairs || []).map(function (p) { return Object.assign({}, p); });
    if (!pairs[i]) throw new Error("That game is no longer in the pairings.");
    if (resultNeedsGameLink(value) && !/^https:\/\//i.test(pairs[i].link || "")) throw new Error("Add the game link first. Results of 1-0, 0-1 and 0.5-0.5 need one.");
    pairs[i].result = value;
    if (!readResult(value).forfeit) { pairs[i].blackEligible = false; pairs[i].whiteEligible = false; }
    await db.doc("pairings/round-" + round()).update({ pairs: pairs, nextLadder: null });
  }, value ? "Result saved." : "Result cleared.", true);
}

/* Saves when one game is scheduled (UTC, as "2026-12-14 18:00"; empty clears it). Saved on the game as scheduled, in milliseconds. */
function saveGameScheduled(i, text) {
  var saved = pairingsDocs.find(function (x) { return x.round === round(); });
  if (!saved) return;
  var t = parseUtcTime(text);
  if (t.status === "invalid") { toast("Enter the time as YYYY-MM-DD HH:MM in UTC, for example 2026-12-14 18:00.", true); render(); return; }
  act(async function () {
    var pairs = (saved.pairs || []).map(function (p) { return Object.assign({}, p); });
    if (!pairs[i]) throw new Error("That game is no longer in the pairings.");
    pairs[i].scheduled = t.status === "ok" ? t.time : null;
    await db.doc("pairings/round-" + round()).update({ pairs: pairs });
  }, t.status === "ok" ? "Scheduled time saved." : "Scheduled time cleared.", true);
}

/* Saves one game's link, which must start with https://. */
function saveGameLink(i, url) {
  var saved = pairingsDocs.find(function (x) { return x.round === round(); });
  if (!saved) return;
  if (url && !/^https:\/\/\S+$/i.test(url)) { toast("Enter the full game link, starting with https://", true); render(); return; }
  act(async function () {
    var pairs = (saved.pairs || []).map(function (p) { return Object.assign({}, p); });
    if (!pairs[i]) throw new Error("That game is no longer in the pairings.");
    if (!url && resultNeedsGameLink(pairs[i].result)) throw new Error("This result needs a game link. Clear the result first to remove the link.");
    pairs[i].link = url;
    await db.doc("pairings/round-" + round()).update({ pairs: pairs, nextLadder: null });
  }, url ? "Game link saved." : "Game link removed.", true);
}

/* Importing a ladder replaces the whole ladder record, so every setting that is not part of the import is carried over by hand:
   the yellow card length, the challenge cutoff, the contact-by and finish-by deadlines, and when the round started. */
var SETTINGS_KEPT_ON_IMPORT = ["yellowCardRounds", "cutoff", "contactBy", "finishBy", "roundStartedAt"];

function settingsKeptOnImport() {
  var kept = {};
  if (ladder) SETTINGS_KEPT_ON_IMPORT.forEach(function (k) { if (ladder[k] != null) kept[k] = ladder[k]; });
  return kept;
}

/* Imports the LADDER tab of the starting workbook as the live ladder (rank, username, immunity). Saved with source: "workbook". */
function importLadderFromWorkbook() {
  act(async function () {
    var parsed = playersFromRows(workbookRows(LADDER_TAB.name));
    await db.doc("ladder/current").set(Object.assign({
      players: parsed.players,
      challengeReach: ladder ? challengeReach() : 5,
      round: ladder ? round() : 1,
      importedAt: (ladder && ladder.importedAt) || Date.now(),
      source: "workbook",
      lastImportedAt: Date.now()
    }, settingsKeptOnImport()));
    toast("Imported " + parsed.players.length + " players from the workbook.");
  });
}

function startNextRound() {
  var expiredCards = expiredYellowCards(round() + 1);
  act(async function () {
    var d = challengeState(), r = round(), oldChallenges = challenges.slice();
    var saved = pairingsDocs.find(function (x) { return x.round === r; });
    var bad = gamesMissingInfo(saved);
    if (bad.length) throw new Error("Can't start the next round. " + bad.slice(0, 4).join("; ") + ".");
    if (saved && (saved.pairs || []).length && !saved.nextLadder) throw new Error("Save new standings first, so the new ladder is ready.");
    var parsedCutoff = parseUtcTime(nextRoundCutoffDraft == null ? utcTimeToInputText(defaultChallengeCutoff()) : nextRoundCutoffDraft);
    if (parsedCutoff.status === "invalid") throw new Error("Enter the challenge cutoff as YYYY-MM-DD HH:MM in 24-hour UTC time, or leave it empty to use the default.");
    var nc = parsedCutoff.status === "empty" ? defaultChallengeCutoff() : parsedCutoff.time;
    var curCh = currentChallengers(d);
    var res = applyInactivity(saved ? (saved.nextLadder ? readNewLadder(saved) : ladderAfterResults(saved)) : players().map(function (q) { return Object.assign({}, q); }), curCh);
    var chIds = Array.from(curCh);
    if (saved) await db.doc("pairings/round-" + r).update({ challengers: chIds });
    else await db.doc("pairings/round-" + r).set({ round: r, challengers: chIds, pairs: [], start: currentRanks(), savedAt: Date.now() });
    /* The ladder update is the moment the new round begins. Everything before it can safely be repeated, so a failure
       there leaves the old round untouched. Everything after it is clean-up: each step is tried on its own, and anything
       that fails is reported by name instead of stopping the rest. */
    await db.doc("ladder/current").update({ round: r + 1, players: res.players, roundStartedAt: Date.now(), cutoff: nc, contactBy: null, finishBy: null });
    nextRoundCutoffDraft = null; cutoffDraft = null; contactByDraft = null; finishByDraft = null;
    pairingAttempts = [];
    var cleanup = res.events.map(function (ev) {
      return { what: "the inactivity record for " + ev.name, kind: "inactivity", ev: ev, run: function () { return db.doc(inactivityRecordId(r, ev.playerId)).set(Object.assign({ at: Date.now() }, ev)); } };
    }).concat(oldChallenges.map(function (c) {
      return { what: "a challenge", kind: "challenge", run: function () { return db.doc("challenges/" + c.id).delete(); } };
    })).concat(expiredCards.map(function (k) {
      return { what: "the yellow card for " + k.name, kind: "card", run: function () { return db.doc("cards/" + k.id).delete(); } };
    }));
    var outcomes = await Promise.all(cleanup.map(function (w) { return w.run().then(function () { return null; }, function () { return w; }); }));
    var failed = outcomes.filter(Boolean);
    if (failed.length) {
      var recs = failed.filter(function (w) { return w.kind === "inactivity"; }).map(function (w) { return w.what; });
      var chs = failed.filter(function (w) { return w.kind === "challenge"; }).length;
      var cds = failed.filter(function (w) { return w.kind === "card"; }).map(function (w) { return w.what; });
      unsavedInactivity = failed.filter(function (w) { return w.kind === "inactivity"; }).map(function (w) { return { round: r, ev: w.ev }; });
      throw new Error("Round " + (r + 1) + " has started, but clean-up did not finish. " + (recs.length ? "Not saved: " + recs.join(", ") + ". " : "") + (chs ? chs + (chs === 1 ? " old challenge was" : " old challenges were") + " not cleared; use Clear All Challenges. " : "") + (cds.length ? "Not removed: " + cds.join(", ") + ". Remove them under Yellow and Red Cards. " : "") + (recs.length ? "You can retry the inactivity records from the warning at the top of Moderator Tools. " : "") + "Everything else is done.");
    }
  }, "Round " + (round() + 1) + " started. Results and inactivity are applied to the ladder, and bye requests and challenges are cleared." + (expiredCards.length ? " Yellow cards removed because they have run out: " + expiredCards.map(function (k) { return k.name; }).join(", ") + "." : ""));
}

/* ---------- Data export (workbook backup) ---------- */
/* A saved millisecond time as "2026-12-02 21:30 UTC". Anything else is returned unchanged. */
function utcTimeText(v) { return typeof v === "number" && v > 1e11 ? new Date(v).toISOString().slice(0, 16).replace("T", " ") + " UTC" : v; }

/* Turns saved documents into spreadsheet rows. The first row is the column names: first the columns in `first` (in that order),
   then every other field found in the documents except those in `skip`. Objects are written as JSON and fields ending in "At" as times. */
function tableFromDocs(docs, first, skip) {
  var cols = (first || []).slice();
  (docs || []).forEach(function (d) { Object.keys(d).forEach(function (k) { if (cols.indexOf(k) < 0 && (skip || []).indexOf(k) < 0) cols.push(k); }); });
  var rows = [cols];
  (docs || []).forEach(function (d) {
    rows.push(cols.map(function (k) {
      var v = d[k];
      if (v == null) return "";
      if (typeof v === "object") return JSON.stringify(v);
      return /(^at$|At$)/.test(k) ? utcTimeText(v) : v;
    }));
  });
  return rows;
}

/* The Games sheet: one row per game in the given rounds' saved pairings, with White, Black and who the challenger was. */
function gamesSheetRows(docs) {
  var rows = [["Round", "Pairing", "White", "Black", "White rank", "Black rank", "Result", "Game link", "Source", "Challenger"]];
  docs.slice().sort(function (a, b) { return (a.round || 0) - (b.round || 0); }).forEach(function (doc) {
    (doc.pairs || []).forEach(function (g, i) {
      rows.push([doc.round, g.pairingNumber || i + 1, g.whiteName, g.blackName, g.whiteRank || "", g.blackRank || "", g.result ? (normalizeResult(g.result) || g.result) : "", g.link || "", g.source || "", gameChallengerName(g) || ""]);
    });
  });
  return rows;
}

/* The Byes sheet: every bye request (or only the given round's), oldest first. */
function byesSheetRows(onlyRound) {
  var rows = [["Round", "Player", "Requested at"]];
  byesAndRevocations.filter(function (m) { return m.type === "bye" && (onlyRound == null || m.round === onlyRound); })
    .sort(function (a, b) { return (a.round || 0) - (b.round || 0) || (a.at || 0) - (b.at || 0); })
    .forEach(function (m) { rows.push([m.round, knownPlayerName(m.playerId) || m.playerId, utcTimeText(m.at) || ""]); });
  return rows;
}

/* The Ladder sheet: rank, name, and whether they are immune or have a bye request right now. */
function ladderSheetRows() {
  var d = challengeState(), rows = [["Rank", "Name", "Immune", "Bye"]];
  players().forEach(function (p, i) { rows.push([i + 1, p.name, isImmune(p, d) ? "yes" : "no", d.byeRequests.has(p.id) ? "yes" : "no"]); });
  return rows;
}

/* The Challenges sheet: this round's challenges, oldest first, with readable column names. */
function challengesSheetRows() {
  var cols = ["round", "challengerName", "challengerRank", "targetName", "targetRank", "preference", "at"];
  var rows = tableFromDocs(challenges.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); }), cols, ["id", "challengerId", "targetId", "status"]);
  var names = { round: "Round", challengerName: "Challenger", challengerRank: "Challenger rank", targetName: "Challenged", targetRank: "Challenged rank", preference: "Choice number", at: "Sent at" };
  rows[0] = rows[0].map(function (c) { return names[c] || c; });
  return rows;
}

/* The Ranks At Round Start sheet: every saved round's starting ladder. */
function ranksSheetRows() {
  var rows = [["Round", "Rank at start of round", "Name"]];
  pairingsDocs.slice().sort(function (a, b) { return (a.round || 0) - (b.round || 0); }).forEach(function (doc) {
    Object.keys(doc.start || {}).map(function (id) { return [id, Number(doc.start[id]) || 0]; }).sort(function (x, y) { return x[1] - y[1]; })
      .forEach(function (e) { rows.push([doc.round, e[1], knownPlayerName(e[0]) || e[0]]); });
  });
  return rows;
}

/* Every player with a profile page: on the ladder, withdrawn, or only seen in past games or cards, plus anyone who has a saved profile record. */
function profilePlayers() {
  var list = knownPlayers().slice();
  profileDocs.forEach(function (d) { if (!list.some(function (o) { return o.id === d.id; })) list.push({ id: d.id, name: d.id }); });
  return list;
}

/* The Profiles sheet: name, status (on the ladder or withdrawn) and every saved profile field. */
function profilesSheetRows() {
  var byId = {}; profileDocs.forEach(function (d) { byId[d.id] = d; });
  var docs = profilePlayers().map(function (o) {
    var d = Object.assign({}, byId[o.id] || {}); delete d.id;
    return Object.assign({ name: o.name, status: indexOf(o.id) >= 0 ? "On ladder" : "Withdrawn" }, d);
  });
  var rows = tableFromDocs(docs, ["name", "status"], []);
  rows[0] = rows[0].map(function (c) { return c === "name" ? "Name" : c === "status" ? "Status" : c; });
  return rows;
}

/* All sheets for "Export All Data (Excel)", as [tab name, rows]. */
function allDataSheets() {
  return [
    ["Ladder", ladderSheetRows()], ["Games", gamesSheetRows(pairingsDocs)], ["Ranks At Round Start", ranksSheetRows()],
    ["Challenges", challengesSheetRows()], ["Byes", byesSheetRows(null)],
    ["Inactivity", tableFromDocs(inactivityDocs, ["round", "playerName", "at"], ["id"])],
    ["Cards", tableFromDocs(cardDocs, ["name", "type", "round", "note", "at"], ["id", "playerId"])],
    ["Profiles", profilesSheetRows()]
  ];
}

/* The sheets for "Export Current Round (Excel)": this round's ladder, games, challenges and byes. */
function currentRoundSheets() {
  var R = round(), doc = pairingsDocs.find(function (x) { return x.round === R; });
  return [["Ladder", ladderSheetRows()], ["Games", gamesSheetRows(doc ? [doc] : [])], ["Challenges", challengesSheetRows()], ["Byes", byesSheetRows(R)]];
}

/* Offers a file to the viewer for saving. Always resolves: true when it was saved, false when the viewer cancelled or it could not be saved
   (an error message is shown for the second case). okMessage is shown when it is saved. */
function saveDownload(filename, data, okMessage) {
  if (!downloads) return Promise.resolve(false);
  return downloads.save({ filename: filename, data: data })
    .then(function () { if (okMessage) toast(okMessage); return true; })
    .catch(function (e) { if (!e || e.code !== "declined") toast("The file could not be saved here.", true); return false; });
}

/* Builds an .xlsx workbook from [tab name, rows] sheets and offers it for download. */
function downloadWorkbook(sheets, name) {
  if (!downloads) return;
  if (typeof XLSX === "undefined") { toast("The spreadsheet library didn't load, so the workbook can't be built here.", true); return; }
  var wb = XLSX.utils.book_new();
  sheets.forEach(function (sh) { XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sh[1]), sh[0]); });
  saveDownload(name + ".xlsx", XLSX.write(wb, { bookType: "xlsx", type: "array" }), "Export saved.");
}

/* Today's date as 2026-12-02, for file names. */
function todayStamp() { return new Date().toISOString().slice(0, 10); }

/* Spreadsheet of everything (read-only copy; it cannot be restored from). */
function exportAllToExcel() { downloadWorkbook(allDataSheets(), "4545-ladder-all-data-" + todayStamp()); }

/* Spreadsheet of this round only. */
function exportCurrentRoundToExcel() { downloadWorkbook(currentRoundSheets(), "4545-ladder-round-" + round() + "-" + todayStamp()); }

/* The Full Backup file contents: the ladder record and every collection. This is the only file Restore reads. */
var BACKUP_APP = "4545-ladder-backup", BACKUP_VERSION = 3;   /* backups from before the saved data was renamed (versions 1 and 2) can no longer be restored */

function fullBackupData() {
  var copies = function (a) { return a.map(function (x) { return Object.assign({}, x); }); };
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), round: round(), ladder: ladder, pairings: copies(pairingsDocs), challenges: copies(challenges), byesAndRevocations: copies(byesAndRevocations), inactivity: copies(inactivityDocs), cards: copies(cardDocs), profiles: copies(profileDocs) };
}

/* Offers the Full Backup (JSON) for download. */
function downloadFullBackup() {
  saveDownload("4545-ladder-backup-" + todayStamp() + ".json", JSON.stringify(fullBackupData(), null, 2), "Backup saved.");
}

/* The collections a backup contains and Restore replaces. */
var RESTORED_COLLECTIONS = ["pairings", "challenges", "byesAndRevocations", "inactivity", "cards", "profiles"];

/* Reads a chosen backup file and, if it is a valid ladder backup of a version this page understands, keeps it in backupToRestore
   for the moderator to confirm. Otherwise sets restoreMessage. */
function chooseBackupFile(file) {
  backupToRestore = null; restoreMessage = "";
  if (!file) { render(); return; }
  var rd = new FileReader();
  rd.onload = function () {
    try {
      var b = JSON.parse(String(rd.result));
      if (!b || typeof b !== "object" || !b.ladder || typeof b.ladder !== "object" || !Array.isArray(b.pairings)) throw new Error("bad");
      if (b.app != null && b.app !== BACKUP_APP) throw new Error("bad");
      RESTORED_COLLECTIONS.forEach(function (c) { if (b[c] != null && !Array.isArray(b[c])) throw new Error("bad"); });
      if (Number(b.version) < 3) { restoreMessage = "This backup was made before the saved data was renamed, so it can't be restored here."; render(); return; }
      if (Number(b.version) > BACKUP_VERSION) { restoreMessage = "This backup was made by a newer version of the page, so it can't be restored here."; render(); return; }
      backupToRestore = b;
    } catch (e) { restoreMessage = "That file isn't a ladder backup. Choose a file made with Full Backup (JSON)."; }
    render();
  };
  rd.onerror = function () { restoreMessage = "The file couldn't be read."; render(); };
  rd.readAsText(file);
}

/* One sentence describing a backup file (when it was made and how much it holds), shown before restoring. */
function backupSummary(b) {
  var n = function (k) { return (b[k] || []).length; };
  return "Backup from " + (b.exportedAt ? utcTimeText(Date.parse(b.exportedAt)) : "an unknown time") + ": round " + (b.ladder.round || "?") + ", " + (b.ladder.players || []).length + " players, " + n("pairings") + " saved rounds, " + n("challenges") + " challenges, " + n("byesAndRevocations") + " byes and revocations, " + n("cards") + " cards, " + n("profiles") + " profiles.";
}

/* Replaces everything with the loaded backup. First a safety copy of the current data is offered for download (cancelling that
   does not stop the restore). Then, one step at a time: every item in the backup is saved, items that are not in the backup are deleted, and
   the ladder record is replaced last. The database cannot do this all at once, so if a step fails the message says how far it got and the
   backup stays loaded: choosing Restore again is safe and finishes the job, because every item is saved under its own id. */
function restoreFromBackup() {
  var b = backupToRestore; if (!b) return;
  act(async function () {
    await saveDownload("4545-ladder-safety-copy-" + todayStamp() + ".json", JSON.stringify(fullBackupData(), null, 2), "Safety copy of the current data saved.");
    var strip = function (d) { var o = Object.assign({}, d); delete o.id; return o; };
    var current = { pairings: pairingsDocs, challenges: challenges, byesAndRevocations: byesAndRevocations, inactivity: inactivityDocs, cards: cardDocs, profiles: profileDocs };
    var writes = [], deletes = [];
    RESTORED_COLLECTIONS.forEach(function (col) {
      var keep = {};
      (b[col] || []).forEach(function (row) {
        /* An item without an id is added as a new document, so restoring twice would add it twice. Every item in a backup has an id. */
        if (!row.id) { writes.push(function () { return db.collection(col).add(strip(row)); }); return; }
        keep[row.id] = 1;
        writes.push(function () { return db.doc(col + "/" + row.id).set(strip(row)); });
      });
      (current[col] || []).forEach(function (old) { if (!keep[old.id]) deletes.push(function () { return db.doc(col + "/" + old.id).delete(); }); });
    });
    var steps = writes.concat(deletes).concat([function () { return db.doc("ladder/current").set(b.ladder); }]), done = 0;
    try {
      for (var i = 0; i < steps.length; i++) { await steps[i](); done++; }
    } catch (e) {
      restoreMessage = "Restore stopped partway (" + done + " of " + steps.length + " steps done). Choose Restore again to finish. The backup file is still loaded. (" + errText(e) + ")";
      throw new Error(restoreMessage);
    }
    backupToRestore = null; restoreMessage = "";
  }, "Backup restored.");
}

/* The Restore From Backup part of the Export/Restore section. */
function restoreBlock() {
  return h("div", { class: "stack-tight space-above" },
    h("h3", { text: "Restore From Backup" }),
    h("p", { class: "small muted", text: "Choose a file made with Full Backup (JSON). Restoring replaces everything on this site with the contents of the backup." }),
    h("input", { type: "file", accept: ".json,application/json", disabled: busy, onchange: function (e) { chooseBackupFile(e.target.files && e.target.files[0]); e.target.value = ""; } }),
    restoreMessage ? h("p", { class: "small warn-text", text: restoreMessage }) : null,
    backupToRestore ? h("div", { class: "confirm-note" },
      h("span", { text: backupSummary(backupToRestore) + " Restore it? This replaces all current ladder data, rounds, challenges, byes, cards and profiles, and can't be undone. A backup of the current data will be prepared for download automatically first; if you don't need it, you can safely cancel that download and the restore will continue." }),
      h("div", { class: "row" },
        h("button", { class: "danger", disabled: busy, onclick: restoreFromBackup }, "Restore"),
        h("button", { class: "ghost", disabled: busy, onclick: function () { backupToRestore = null; render(); } }, "Cancel"))) : null);
}

/* The Export/Restore section of Moderator Tools: the three download buttons, then the restore box. */
function exportBlock() {
  return h("div", { class: "stack-tight space-above" },
    downloads ? h("h3", { text: "Export Data" }) : null,
    downloads ? h("p", { class: "small muted", text: "Download a spreadsheet you can keep as a record or open in Google Sheets. The full backup (JSON) keeps every field and is the only file Restore can use." }) : null,
    downloads ? h("div", { class: "row" },
      h("button", { class: "ghost", onclick: exportAllToExcel }, "Export All Data (Excel)"),
      h("button", { class: "ghost", onclick: exportCurrentRoundToExcel }, "Export Current Round (Excel)"),
      h("button", { class: "ghost", onclick: downloadFullBackup }, "Full Backup (JSON, used to restore)")) : null,
    downloads ? h("p", { class: "small muted", text: "Current Round includes this round's ladder list, games, challenges and byes." }) : null,
    restoreBlock());
}

/* ---------- spreadsheet parsing ---------- */
function parseDelimitedText(text) {
  var first = text.split(/\r?\n/).find(function (l) { return l.trim(); }) || "";
  var delim = first.indexOf("\t") >= 0 ? "\t" : first.indexOf(",") >= 0 ? "," : first.indexOf(";") >= 0 ? ";" : ",";
  var rows = [], row = [], cur = "", inQ = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); rows.push(row); row = []; cur = "";
    } else cur += ch;
  }
  row.push(cur); rows.push(row);
  return rows;
}

/* A start date typed as YYYY-MM-DD or day/month/year, as YYYY-MM-DD; null if it is empty or not a real date. */
function parseStartDate(text) {
  var t = String(text == null ? "" : text).trim(), y, mo, d;
  var iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t), dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (iso) { y = +iso[1]; mo = +iso[2]; d = +iso[3]; } else if (dmy) { d = +dmy[1]; mo = +dmy[2]; y = +dmy[3]; } else return null;
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return y + "-" + ("0" + mo).slice(-2) + "-" + ("0" + d).slice(-2);
}

/* Turns rows (with or without a Rank / Name / Immunity / Start Date header) into a ladder list.
   A Rank of W marks a withdrawn player: they are left off the ladder. Returns { players, withdrawn, starts, dups }:
   withdrawn is [{ id, name }], starts is { player id: YYYY-MM-DD } for anyone with a start date, dups are repeated names. */
function playersFromRows(rows) {
  rows = rows.map(function (r) { return r.map(function (c) { return String(c == null ? "" : c).trim(); }); })
             .filter(function (r) { return r.some(Boolean); });
  if (!rows.length) throw new Error("No rows found.");
  var norm = function (s) { return s.toLowerCase().replace(/[^a-z]/g, ""); };
  var head = rows[0].map(norm);
  var rankKeys = ["rank", "ranking", "position", "pos", "spot", "place", "ladderrank"];
  var nameKeys = ["name", "username", "player", "playername", "fullname"];
  var hasHeader = head.some(function (x) { return rankKeys.indexOf(x) >= 0 || nameKeys.indexOf(x) >= 0; });
  var iRank = -1, iName = -1, iImm = -1, iStart = -1;
  var isWithdrawnRank = function (s) { return /^w(ithdrawn)?$/i.test(s || ""); };
  if (hasHeader) {
    iRank = head.findIndex(function (x) { return rankKeys.indexOf(x) >= 0; });
    iName = head.findIndex(function (x) { return nameKeys.indexOf(x) >= 0; });
    iImm = head.findIndex(function (x) { return x.indexOf("immun") === 0; });
    iStart = head.findIndex(function (x) { return x.indexOf("start") === 0 || x.indexOf("join") === 0; });
    if (iName < 0) iName = iRank === 0 ? 1 : 0;
    rows = rows.slice(1);
  } else if (rows[0].length > 1 && (/^\d+$/.test(rows[0][0]) || isWithdrawnRank(rows[0][0]))) { iRank = 0; iName = 1; }
  else { iName = 0; }
  var list = [];
  rows.forEach(function (r, n) {
    var name = (r[iName] || "").trim();
    if (!name) return;
    var wd = iRank >= 0 && isWithdrawnRank(r[iRank]);
    var rk = iRank >= 0 && /^\d+$/.test(r[iRank] || "") ? Number(r[iRank]) : null;
    if (iRank >= 0 && rk == null && !wd) return;
    var im = iImm >= 0 && /^(y|yes|true|1|x|immune)$/i.test(r[iImm] || "");
    var startText = iStart >= 0 ? (r[iStart] || "") : "", start = parseStartDate(startText);
    if (startText && !start) throw new Error("The start date for " + name + " (" + startText + ") isn't a date. Use YYYY-MM-DD or day/month/year.");
    list.push({ rank: rk, name: name, earnedImmune: im, withdrawn: wd, start: start, n: n });
  });
  if (!list.length) throw new Error("No player names found. The sheet needs a Name column.");
  var ranked = list.filter(function (p) { return !p.withdrawn; });
  if (ranked.every(function (p) { return p.rank != null; })) ranked.sort(function (a, b) { return a.rank - b.rank || a.n - b.n; });
  var seen = {}, starts = {}, withdrawn = [];
  var idFor = function (p) {
    var base = playerIdFromUsername(p.name), id = base, k = 2;
    while (seen[id]) id = base + "-" + k++;
    seen[id] = true;
    if (p.start) starts[id] = p.start;
    return id;
  };
  var out = ranked.map(function (p) { return { id: idFor(p), name: p.name, earnedImmune: p.earnedImmune }; });
  list.filter(function (p) { return p.withdrawn; }).forEach(function (p) { withdrawn.push({ id: idFor(p), name: p.name }); });
  var names = {}, dups = [];
  out.concat(withdrawn).forEach(function (p) { var key = p.name.toLowerCase(); if (names[key]) dups.push(p.name); names[key] = true; });
  return { players: out, withdrawn: withdrawn, starts: starts, dups: dups };
}

/* Runs a ladder import, keeps the result as a preview to confirm (or shows the error), and redraws. */
function previewLadderImport(fn) {
  ladderImportError = ""; pendingLadderImport = null;
  try { pendingLadderImport = fn(); } catch (e) { ladderImportError = e.message || "That file could not be read."; }
  render();
}

/* Shows a preview of the ladder text pasted into the import box. */
function previewPastedLadder() {
  previewLadderImport(function () { return playersFromRows(parseDelimitedText(pastedLadderText)); });
}

/* Fills the preview with an example ladder so the page can be tried out. */
function useExampleLadder() {
  var names = ["Avery Lindqvist", "Marcus Oyelaran", "Priya Raman", "Tomás Herrera", "Hana Kobayashi", "Declan Murphy", "Sofia Petrov", "Jamal Whitfield", "Ingrid Solheim", "Wei Zhang", "Nadia Haddad", "Owen Fitzgerald"];
  previewLadderImport(function () {
    return { players: names.map(function (n, i) { return { id: n.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: n, earnedImmune: i === 2 || i === 6 }; }), withdrawn: [], starts: {}, dups: [], sample: true };
  });
}

/* Saves what a ladder import says about people's profiles: a start date for anyone who has one, and a profile (name and start date) for each
   withdrawn player. Never touches availability or time control. */
async function saveImportedProfiles(imp) {
  var ids = Object.keys(imp.starts || {}).concat((imp.withdrawn || []).map(function (p) { return p.id; }));
  for (var i = 0; i < ids.length; i++) {
    var id = ids[i];
    if (ids.indexOf(id) !== i) continue;
    var wd = (imp.withdrawn || []).find(function (p) { return p.id === id; });
    var next = Object.assign({}, savedProfile(id) || {}); delete next.id;
    if (imp.starts && imp.starts[id]) next.startDate = imp.starts[id];
    if (wd && !next.name) next.name = wd.name;
    next.updatedAt = Date.now();
    await db.doc("profiles/" + id).set(next);
  }
}

/* Makes the pending imported ladder the live ladder. */
function loadImportedLadder() {
  if (!pendingLadderImport) return;
  var imp = pendingLadderImport;
  act(async function () {
    /* The platform may check the usernames (the GitHub site asks Lichess) and replace them with Lichess's own spelling. */
    if (!imp.sample) imp = Object.assign({}, imp, { players: await PLATFORM.withOfficialNames(imp.players) });
    await db.doc("ladder/current").set(Object.assign({
      players: imp.players,
      challengeReach: ladder ? challengeReach() : 5,
      round: ladder ? round() : 1,
      importedAt: Date.now()
    }, settingsKeptOnImport()));
    await saveImportedProfiles(imp);
    pendingLadderImport = null; pastedLadderText = "";
  }, "Ladder loaded: " + imp.players.length + " players" + (imp.withdrawn && imp.withdrawn.length ? " and " + imp.withdrawn.length + " withdrawn" : "") + ".");
}

/* Strikes lower a player one rank; a third round after being marked removes them. Returns the new order and what happened. */
function applyInactivity(order, curCh) {
  var removed = new Set(), pen = new Set(), events = [];
  order.forEach(function (p, i) {
    var S = inactiveStreak(p.id, round(), curCh);
    if (S >= 6) { removed.add(p.id); events.push({ type: "removed", round: round(), playerId: p.id, name: p.name, rank: i + 1 }); }
    else if (S === 4 || S === 5) { pen.add(p.id); events.push({ type: "strike", strike: S - 3, round: round(), playerId: p.id, name: p.name, rank: i + 1 }); }
  });
  var out = order.filter(function (p) { return !removed.has(p.id); });
  for (var i = out.length - 2; i >= 0; i--) {
    if (pen.has(out[i].id) && !pen.has(out[i + 1].id)) { var t = out[i]; out[i] = out[i + 1]; out[i + 1] = t; }
  }
  return { players: out, events: events };
}

function inactivityNote() {
  var d = challengeState(), saved = pairingsDocs.find(function (x) { return x.round === round(); });
  var base = saved ? ladderAfterResults(saved) : players();
  var ev = applyInactivity(base, currentChallengers(d)).events;
  var st = ev.filter(function (e) { return e.type === "strike"; }).map(function (e) { return e.name + " (strike " + e.strike + ")"; });
  var rm = ev.filter(function (e) { return e.type === "removed"; }).map(function (e) { return e.name; });
  return (st.length ? " Inactive strikes, moved down one spot: " + st.join(", ") + "." : "") + (rm.length ? " Removed from the ladder for inactivity: " + rm.join(", ") + "." : "");
}

/* The id a round's inactivity record is stored under: one record per player per round. */
function inactivityRecordId(round, playerId) { return "inactivity/r" + round + "-" + playerId; }

/* The warning at the top of Moderator Tools when inactivity records from starting a round could not be saved. */
function unsavedInactivityWarning() {
  if (!unsavedInactivity.length) return null;
  return h("div", { role: "alert", style: "background:var(--draw-bg);border:1px solid var(--warn);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px" },
    h("b", { text: unsavedInactivity.length === 1 ? "1 inactivity record was not saved" : unsavedInactivity.length + " inactivity records were not saved" }),
    h("span", { class: "small", text: unsavedInactivity.map(function (u) { return u.ev.name + " (" + (u.ev.type === "removed" ? "removed" : "strike " + u.ev.strike) + ", round " + u.round + ")"; }).join(", ") + ". The ladder itself is correct; these only affect the history log. Retry now, or reload the page and use Add Inactivity Record under Inactive Players." }),
    h("div", { class: "row" }, h("button", { disabled: busy, onclick: retryInactivityRecords }, "Retry saving inactivity records")));
}

/* Tries again to save the inactivity records that failed when the round was started. Those that save are dropped from the list. */
function retryInactivityRecords() {
  var todo = unsavedInactivity.slice();
  act(async function () {
    var outcomes = await Promise.all(todo.map(function (u) {
      return db.doc(inactivityRecordId(u.round, u.ev.playerId)).set(Object.assign({ at: Date.now() }, u.ev)).then(function () { return null; }, function () { return u; });
    }));
    unsavedInactivity = outcomes.filter(Boolean);
    if (unsavedInactivity.length) throw new Error(unsavedInactivity.length + " inactivity record" + (unsavedInactivity.length === 1 ? " is" : "s are") + " still not saved. Try again in a moment.");
  }, "Inactivity records saved.");
}

/* Adds one inactivity record to the history log, or replaces the one already stored for that player and round.
   It never changes anyone's current inactivity status or the ladder. */
function saveInactivityRecord(replace) {
  var dr = inactivityDraft, pl = knownPlayers().find(function (q) { return q.id === dr.playerId; });
  var rd = Math.floor(Number(dr.round || round() - 1)), rk = dr.rank === "" ? null : Math.floor(Number(dr.rank));
  var removed = dr.type === "removed";
  if (!pl) { toast("Choose a player.", true); return; }
  if (!(rd >= 1)) { toast("Enter the round that ended with this record.", true); return; }
  if (removed && !(rk >= 1)) { toast("Enter the rank the player was removed from.", true); return; }
  if (rk != null && !(rk >= 1)) { toast("Rank must be a whole number, or leave it empty.", true); return; }
  var id = inactivityRecordId(rd, pl.id);
  if (!replace && inactivityDocs.some(function (e) { return e.id === "r" + rd + "-" + pl.id; })) { ask("inacreplace"); return; }
  var rec = { at: Date.now(), type: removed ? "removed" : "strike", round: rd, playerId: pl.id, name: pl.name };
  if (!removed) rec.strike = dr.type === "strike2" ? 2 : 1;
  if (rk != null) rec.rank = rk;
  act(async function () {
    await db.doc(id).set(rec);
    inactivityDraft = { playerId: "", type: dr.type, round: "", rank: "" }; confirmKey = null;
  }, "Inactivity record saved.");
}

/* The Add Inactivity Record form shown under Inactive Players. */
function inactivityRecordForm() {
  var dr = inactivityDraft, st = "font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:9px 10px;max-width:100%";
  var existing = dr.playerId && inactivityDocs.find(function (e) { return e.id === "r" + Math.floor(Number(dr.round || round() - 1)) + "-" + dr.playerId; });
  return h("div", { class: "stack" },
    h("h3", { text: "Add Inactivity Record" }),
    h("p", { class: "small muted", text: "Adds a record to the history above, for example one that failed to save when a round was started. It does not change anyone's current inactivity status or the ladder. If a record already exists for that player and round, you are asked before it is replaced." }),
    h("div", { class: "row" },
      h("label", { class: "field", for: "inact-player" }, "Player", h("select", { id: "inact-player", onchange: function (e) { inactivityDraft.playerId = e.target.value; } },
        h("option", { value: "" }, "Choose a player"),
        knownPlayers().map(function (q) { return h("option", { value: q.id, selected: q.id === dr.playerId }, q.name); }))),
      h("label", { class: "field", for: "inact-type" }, "Record", h("select", { id: "inact-type", onchange: function (e) { inactivityDraft.type = e.target.value; render(); } },
        h("option", { value: "strike1", selected: dr.type === "strike1" }, "Strike 1"), h("option", { value: "strike2", selected: dr.type === "strike2" }, "Strike 2"), h("option", { value: "removed", selected: dr.type === "removed" }, "Removed from the ladder"))),
      h("label", { class: "field", for: "inact-round" }, "Round that ended", h("input", { id: "inact-round", type: "number", min: "1", placeholder: String(Math.max(1, round() - 1)), value: dr.round, oninput: function (e) { inactivityDraft.round = e.target.value; } })),
      h("label", { class: "field", for: "inact-rank" }, dr.type === "removed" ? "Rank removed from" : "Rank (optional)", h("input", { id: "inact-rank", type: "number", min: "1", value: dr.rank, style: st, oninput: function (e) { inactivityDraft.rank = e.target.value; } }))),
    confirmKey === "inacreplace" && existing
      ? confirmBox("A record already exists for " + existing.name + " in round " + existing.round + " (" + (existing.type === "removed" ? "removed" : "strike " + existing.strike) + "). Replace it?", "Replace record", function () { saveInactivityRecord(true); }, true)
      : h("div", { class: "row" }, h("button", { disabled: busy, onclick: function () { saveInactivityRecord(false); } }, "Save record")));
}

function inactiveSection(d) {
  var ps = players(), curCh = currentChallengers(d);
  var now = [], soon = [], building = [];
  ps.forEach(function (p, i) {
    var S = standingStreak(p.id), S2 = inactiveStreak(p.id, round(), curCh);
    if (S >= 3) now.push({ p: p, rank: i + 1, S: S });
    else if (S >= 1) building.push({ p: p, rank: i + 1, S: S, S2: S2 });
    if (S2 === 3 && S < 3) soon.push({ p: p, rank: i + 1 });
  });
  var pv = applyInactivity(ps, curCh).events;
  var log = inactivityDocs.slice().sort(function (a, b) { return (b.round || 0) - (a.round || 0) || (b.at || 0) - (a.at || 0); });
  var removed = log.filter(function (e) { return e.type === "removed"; });
  var strikes = log.filter(function (e) { return e.type === "strike"; }).slice(0, 8);
  var kids = [
    h("p", { class: "small muted", text: "These lists only count completed rounds. They do not include the current round, except under \"If you start the next round now\", which does. A round counts as no activity for a player who neither issued a challenge nor played a game in that round (for past rounds, anyone who didn't play is taken to have not challenged). Three in a row marks them inactive. Each round after that is a strike and moves them down one spot. The third round after being marked removes them. A single bye is a grace period: it takes one round off the count, so three byes in a row count as two. Any activity clears it." }),
    h("h3", { text: "Inactive now" }),
    now.length ? h("ul", { class: "feed" }, now.map(function (x) {
      return h("li", {}, h("div", { class: "matchup" }, h("b", { text: x.p.name }), " (#" + x.rank + ")", h("div", { class: "meta", text: inactiveLabel(x.S) + ", " + x.S + " rounds without activity" })));
    })) : h("p", { class: "muted", text: "Nobody is inactive." }),
    h("h3", { text: "Building up (not yet inactive)" }),
    building.length ? h("ul", { class: "feed" }, building.map(function (x) {
      return h("li", {}, h("div", { class: "matchup" }, h("b", { text: x.p.name }), " (#" + x.rank + ")",
        h("div", { class: "meta", text: x.S + " of 3 rounds without activity" })));
    })) : h("p", { class: "muted", text: "Nobody is building up rounds without activity." }),
    h("h3", { text: "If you start the next round now" }),
    (pv.length || soon.length) ? h("ul", { class: "feed" },
      soon.map(function (x) { return h("li", {}, h("div", { class: "matchup" }, h("b", { text: x.p.name }), " (#" + x.rank + ")", h("div", { class: "meta", text: "Becomes inactive (3 rounds without activity)" }))); }),
      pv.map(function (e) {
        return h("li", {}, h("div", { class: "matchup" }, h("b", { text: e.name }), " (#" + e.rank + ")",
          h("div", { class: e.type === "removed" ? "meta warn-text" : "meta", text: e.type === "removed" ? "Removed from the ladder" : "Strike " + e.strike + ", moves down one spot" })));
      })) : h("p", { class: "muted", text: "No changes from inactivity." }),
    h("h3", { text: "Removed players" }),
    removed.length ? h("ul", { class: "feed" }, removed.map(function (e) {
      return h("li", {}, h("div", { class: "matchup" }, h("b", { text: e.name }), h("div", { class: "meta", text: "Removed when round " + e.round + " ended, from #" + e.rank })),
        h("span", { class: "meta", text: new Date(e.at || Date.now()).toLocaleDateString(undefined, { month: "short", day: "numeric" }) }));
    })) : h("p", { class: "muted", text: "No one has been removed." }),
    strikes.length ? h("details", {}, h("summary", { text: "Recent Strikes" }),
      h("ul", { class: "rules-list" }, strikes.map(function (e) { return h("li", { text: e.name + ": strike " + e.strike + " after round " + e.round }); }))) : null,
    inactivityRecordForm(),
  ];
  return h("div", { class: "stack" }, kids);
}

/* The yellow cards that have fallen off by the given round, oldest first. */
function expiredYellowCards(forRound) {
  return cardDocs.filter(function (k) { return yellowCardIsDue(k, forRound); }).sort(function (a, b) { return (a.round || 0) - (b.round || 0); });
}

/* A sentence for the Start Round box naming the yellow cards that will be removed when the next round starts. Empty if none. */
function expiringCardsNote() {
  var due = expiredYellowCards(round() + 1);
  return due.length ? " Yellow cards removed because they have run out: " + due.map(function (k) { return k.name; }).join(", ") + "." : "";
}

/* The red cards on record for a player id. */
function redCardsFor(id) { return cardDocs.filter(function (k) { return k.playerId === id && k.type === "red"; }); }

/* Deletes one card by hand. */
function removeCard(card) { act(function () { return db.doc("cards/" + card.id).delete(); }, "Card removed."); }

/* Saves a new yellow card or red card from the form. */
function recordCard() {
  var draft = cardDraft, player = players()[indexOf(draft.playerId)];
  act(async function () {
    if (!player) throw new Error("Choose a player.");
    var r = Math.floor(Number(draft.round || round()));
    if (!(r >= 1)) throw new Error("Enter the round the card was earned in.");
    await db.collection("cards").add({ playerId: player.id, name: player.name, type: draft.type === "red" ? "red" : "yellow", round: r, note: String(draft.note || "").trim().slice(0, 200), at: Date.now() });
    cardDraft = { playerId: "", type: draft.type, round: "", note: "" };
  }, "Card recorded.");
}

/* Saves how many rounds a yellow card lasts. Cards already recorded use the new length straight away. */
function saveYellowCardRounds() {
  var n = Math.floor(Number(yellowCardRoundsDraft == null ? yellowCardRounds() : yellowCardRoundsDraft));
  if (!(n >= 1 && n <= 99)) { toast("Enter a whole number of rounds from 1 to 99.", true); return; }
  act(function () { return db.doc("ladder/current").update({ yellowCardRounds: n }); }, "Yellow cards now last " + n + " rounds.");
  yellowCardRoundsDraft = null;
}

/* The box for changing how long a yellow card lasts. */
function yellowCardLengthForm() {
  return h("div", { class: "row" },
    h("label", { class: "field", for: "yellow-rounds" }, "Yellow card length (rounds)",
      h("input", { id: "yellow-rounds", type: "number", min: "1", max: "99", class: "textbox", style: "width:6em", value: yellowCardRoundsDraft == null ? yellowCardRounds() : yellowCardRoundsDraft, oninput: function (e) { yellowCardRoundsDraft = e.target.value; } })),
    h("button", { class: "ghost", disabled: busy, onclick: saveYellowCardRounds }, "Save"));
}

/* The form for recording a card by hand. */
function cardForm() {
  var draft = cardDraft;
  return h("div", { class: "stack" },
    h("div", { class: "row" },
      h("label", { class: "field", for: "card-player" }, "Player", h("select", { id: "card-player", onchange: function (e) { cardDraft.playerId = e.target.value; } },
        h("option", { value: "" }, "Choose a player"),
        players().map(function (p, i) { return h("option", { value: p.id, selected: p.id === draft.playerId }, "#" + (i + 1) + "  " + p.name); }))),
      h("label", { class: "field", for: "card-type" }, "Card", h("select", { id: "card-type", onchange: function (e) { cardDraft.type = e.target.value; } },
        h("option", { value: "yellow", selected: draft.type === "yellow" }, "Yellow"), h("option", { value: "red", selected: draft.type === "red" }, "Red"))),
      h("label", { class: "field", for: "card-round" }, "Round earned", h("input", { id: "card-round", type: "number", min: "1", placeholder: String(round()), value: draft.round, oninput: function (e) { cardDraft.round = e.target.value; } }))),
    h("label", { class: "field", for: "card-note" }, "Note (optional)", h("input", { id: "card-note", type: "text", maxlength: "200", class: "textbox", value: draft.note, oninput: function (e) { cardDraft.note = e.target.value; } })),
    h("div", { class: "row" }, h("button", { disabled: busy, onclick: recordCard }, "Record card")));
}

/* The list of recorded cards, red first then newest first, with a Remove button on each. A yellow card that has run out is highlighted. */
function cardList() {
  var cardsSorted = cardDocs.slice().sort(function (a, b) { return (a.type === b.type ? 0 : a.type === "red" ? -1 : 1) || (b.round || 0) - (a.round || 0); });
  if (!cardsSorted.length) return h("p", { class: "muted", text: "No cards recorded." });
  return h("ul", { class: "feed" }, cardsSorted.map(function (k) {
    var yellow = k.type !== "red", fallsOffRound = yellowCardFallsOffRound(k), isDue = yellowCardIsDue(k);
    return h("li", { style: isDue ? "background:var(--draw-bg);border-radius:6px;padding:6px 8px" : "" },
      h("div", { class: "matchup" }, h("b", { text: k.name }), " ", chip(yellow ? "Yellow" : "Red", yellow ? "bye" : "inactive"),
        h("div", { class: "meta", text: "Earned round " + k.round + (yellow ? ". Falls off in round " + fallsOffRound + (isDue ? ". It has run out and is removed when the next round starts." : ".") : ".") + (k.note ? " " + k.note : "") })),
      h("button", { class: "link", disabled: busy, onclick: function () { removeCard(k); } }, "Remove"));
  }));
}

/* The Yellow and Red Cards section: how it works, the length setting, the form and the list. */
function cardsSection() {
  var n = yellowCardRounds();
  return h("div", { class: "stack" },
    h("p", { class: "small muted", text: "Cards are entered by hand. A yellow card lasts " + n + (n === 1 ? " round" : " rounds") + ": one earned in round 20 covers " + (n === 1 ? "round 21" : "rounds 21 to " + (20 + n)) + " and falls off in round " + (21 + n) + ". It is removed automatically when that round is started, and you can remove it by hand at any time. Red cards stay until you remove them." }),
    yellowCardLengthForm(),
    cardForm(),
    cardList());
}

/* Adds the typed Lichess username to the bottom of the ladder. A player with a red card is only added after the moderator
   confirms, and adding them removes the red card. */
function addPlayer() {
  var username = String(newPlayerUsername || "").trim();
  var id = username ? playerIdFromUsername(username) : "";
  if (username && indexOf(id) < 0 && redCardsFor(id).length && confirmKey !== "addred") { ask("addred"); return; }
  var reds = id ? redCardsFor(id) : [];
  act(async function () {
    if (!username) throw new Error("Enter the player's name.");
    if (indexOf(id) >= 0) throw new Error(username + " is already on the ladder.");
    /* The platform may check the username (the GitHub site asks Lichess) and give back its official spelling; the player is saved under that. */
    var official = await PLATFORM.officialName(username);
    id = playerIdFromUsername(official);
    if (indexOf(id) >= 0) throw new Error(official + " is already on the ladder.");
    reds = redCardsFor(id);
    await db.doc("ladder/current").update({ players: players().concat([{ id: id, name: official, earnedImmune: false }]) });
    try {
      for (var i = 0; i < reds.length; i++) await db.doc("cards/" + reds[i].id).delete();
    } catch (e) {
      newPlayerUsername = ""; confirmKey = null;
      throw new Error(official + " was added, but their red card was not removed. Remove it under Yellow and Red Cards. (" + errText(e) + ")");
    }
    newPlayerUsername = ""; confirmKey = null;
  }, username + " added to the bottom of the ladder." + (reds.length ? " Their red card was removed." : ""));
}

/* Highlighted warning at the top of Moderator Tools for yellow cards that will be removed when the next round starts
   (they fall off in the next round, or already have). Each can also be removed by hand here. */
function expiringCardsWarning() {
  var next = round() + 1, due = expiredYellowCards(next);
  if (!due.length) return null;
  return h("div", { role: "alert", style: "background:var(--draw-bg);border:1px solid var(--warn);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px" },
    h("b", { text: due.length === 1 ? "A yellow card will be removed when round " + next + " starts" : due.length + " yellow cards will be removed when round " + next + " starts" }),
    due.map(function (k) {
      var fallsOffRound = yellowCardFallsOffRound(k);
      return h("div", { class: "row", style: "align-items:center;gap:8px" },
        h("span", { text: k.name + ": earned in round " + k.round + (fallsOffRound > round() ? ", falls off in round " + fallsOffRound + "." : ", fell off in round " + fallsOffRound + " and is still on record.") }),
        h("button", { class: "link", disabled: busy, onclick: function () { removeCard(k); } }, "Remove now"));
    }));
}

/* Removes the chosen player from the ladder (everyone below moves up). Their open challenges are deleted first, so a failure
   leaves them on the ladder and the step can simply be repeated. Their cards are kept. */
function removePlayer() {
  var player = players()[indexOf(playerToRemoveId)];
  act(async function () {
    if (!player) throw new Error("Choose a player to remove.");
    var playerChallenges = challenges.filter(function (c) { return c.challengerId === player.id || c.targetId === player.id; });
    for (var i = 0; i < playerChallenges.length; i++) await db.doc("challenges/" + playerChallenges[i].id).delete();
    await db.doc("ladder/current").update({ players: players().filter(function (q) { return q.id !== player.id; }) });
    playerToRemoveId = ""; confirmKey = null;
  }, player.name + " removed from the ladder. Their cards are kept.");
}

/* The Add a Player form, or the red-card warning when the typed username has a red card. */
function addPlayerForm() {
  var username = String(newPlayerUsername || "").trim();
  if (confirmKey === "addred") {
    return confirmBox("Warning: " + username + " has a red card (" + redCardsFor(playerIdFromUsername(username)).map(function (k) { return "earned in round " + k.round + (k.note ? ", " + k.note : ""); }).join("; ") + "). Do you still want to add them to the ladder? Adding them removes the red card.", "Add and remove red card", addPlayer, true);
  }
  return h("div", { class: "row" },
    h("label", { class: "field", for: "new-player" }, "Lichess username", h("input", { id: "new-player", type: "text", class: "textbox", value: newPlayerUsername, oninput: function (e) { newPlayerUsername = e.target.value; } })),
    h("button", { disabled: busy, onclick: addPlayer }, "Add to ladder"));
}

/* The Remove a Player form: pick a player, then confirm. */
function removePlayerForm() {
  var playerToRemove = players()[indexOf(playerToRemoveId)];
  if (confirmKey === "removeplayer" && playerToRemove) return confirmBox("Remove " + playerToRemove.name + " (#" + (indexOf(playerToRemove.id) + 1) + ") from the ladder?", "Remove", removePlayer, true);
  return h("div", { class: "row" },
    h("label", { class: "field", for: "rem-player" }, "Player", h("select", { id: "rem-player", onchange: function (e) { playerToRemoveId = e.target.value; render(); } },
      h("option", { value: "" }, "Choose a player"),
      players().map(function (p, i) { return h("option", { value: p.id, selected: p.id === playerToRemoveId }, "#" + (i + 1) + "  " + p.name); }))),
    h("button", { class: "danger", disabled: busy || !playerToRemove, onclick: function () { ask("removeplayer"); } }, "Remove from ladder"));
}

/* The Add/Remove a Player section. */
function addRemovePlayerSection() {
  return h("div", { class: "stack" },
    h("p", { class: "small muted", text: "New players go to the bottom of the ladder and, as new players, can challenge anyone above them." }),
    addPlayerForm(),
    h("h3", { text: "Remove a player" }),
    h("p", { class: "small muted", text: "Everyone below moves up one spot. Any open challenges involving them are cleared. Their yellow and red cards stay on record." }),
    removePlayerForm());
}

/* Reads the Player Info tab of the starting workbook and fills in join dates, availability and time control (never overwriting what a profile already has). */
function importPlayerInfoFromWorkbook() {
  act(async function () {
    var title = workbookTabNames().find(function (t) { return t.trim().toLowerCase() === "player info"; });
    if (!title) throw new Error("No tab named Player Info was found.");
    var rows = workbookRows(title);
    var head = (rows[0] || []).map(function (x) { return cellToText(x).toLowerCase(); });
    var col = function (name) { return head.findIndex(function (x) { return x.indexOf(name) === 0; }); };
    var cJoin = col("join"), cUser = col("username"), cAv = col("availability"), cTc = col("preferred");
    if (cUser < 0) throw new Error("The Player Info tab needs a Username column.");
    var done = 0, withdrawnCount = 0;
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r], nm = cellToText(row[cUser]);
      if (!nm) continue;
      var id = playerIdFromUsername(nm);
      var cur = savedProfile(id) || {}, next = Object.assign({}, cur); delete next.id;
      /* Anyone not on the ladder is a withdrawn player: they still get their start date, and a name so their profile can be found. */
      if (indexOf(id) < 0) { withdrawnCount++; if (!next.name && !knownPlayerName(id)) next.name = nm.slice(0, 100); }
      var startDate = parseStartDate(cellToText(row[cJoin]));
      if (startDate) next.startDate = startDate;
      var av = cellToText(row[cAv]).slice(0, 200), tc = cellToText(row[cTc]).slice(0, 200);
      if (av && !next.availability) next.availability = av;
      if (tc && !next.preferredTimeControl) next.preferredTimeControl = tc;
      next.updatedAt = Date.now();
      await db.doc("profiles/" + id).set(next);
      done++;
    }
    toast("Imported info for " + done + " players" + (withdrawnCount ? ", " + withdrawnCount + " of them withdrawn." : "."));
  });
}

/* One saved past round, with its games, in the moderator Past Rounds tools. */
function moderatorRoundGames(doc) {
  var pairs = doc.pairs || [];
  return h("details", { open: openModeratorRounds.has(doc.round), ontoggle: function (e) { if (e.target.open) openModeratorRounds.add(doc.round); else openModeratorRounds.delete(doc.round); } },
    h("summary", { text: "Round " + doc.round + " (" + pairs.length + (pairs.length === 1 ? " game)" : " games)") }),
    h("ul", { class: "feed", style: "padding:8px 0 0;list-style:none" }, pairs.map(function (p, i) {
      return h("li", {},
        h("div", { class: "matchup" },
          h("span", { class: "meta num", text: "Pairing " + (p.pairingNumber || i + 1) + "  " }),
          h("b", { text: p.whiteName }), p.whiteRank ? " (#" + p.whiteRank + ")" : "", " vs ",
          h("b", { text: p.blackName }), p.blackRank ? " (#" + p.blackRank + ")" : "",
          h("div", { class: "meta" }, p.result ? "Result " + (normalizeResult(p.result) || p.result) : "No result entered",
            /^https:\/\//i.test(p.link || "") ? [" · ", h("a", { href: p.link, target: "_blank", rel: "noopener" }, "Game")] : null)));
    })));
}

/* Moderator Tools section for past rounds: import them, review them, or enter one by hand. */
function pastRoundsToolsSection() {
  var past = pairingsDocs.filter(function (x) { return x.round < round(); }).sort(function (a, b) { return b.round - a.round; });
  var kids = [
    h("p", { class: "small muted", text: "Past rounds can be imported from the starting workbook (see Starting Workbook below) as a starting point, or entered by hand. The last three rounds are used to avoid repeat pairings. Importing also sets the current round to the first one without pairings." }),
    h("div", { class: "row" },
      h("button", { disabled: busy || !startingWorkbook, onclick: importPastRoundsFromWorkbook }, past.length ? "Import past rounds again" : "Import past rounds from the workbook"),
      past.length ? h("button", { class: "ghost", onclick: function () { openModeratorRounds = new Set(past.map(function (x) { return x.round; })); render(); } }, "Show all") : null,
      past.length ? h("button", { class: "ghost", onclick: function () { openModeratorRounds = new Set(); render(); } }, "Hide all") : null),
    importProgress ? h("p", { class: "small muted", text: importProgress }) : null,
    past.length ? h("div", { class: "stack-tight" }, past.map(moderatorRoundGames)) : h("p", { class: "muted", text: "No past rounds saved yet." }),
    h("details", { open: pastRoundDraftOpen, ontoggle: function (e) { pastRoundDraftOpen = e.target.open; } },
      h("summary", { text: "Enter a Past Round by Hand" }),
      h("div", { style: "display:flex;flex-direction:column;gap:10px;padding-top:8px" },
        h("p", { class: "small muted", text: "One game per line: White, Black, the result and a link to the game (https://...). All four are required. Separate them with commas, or write the names around \"vs\" followed by the result and the link." }),
        h("label", { class: "field", for: "man-round" }, "Round number", h("input", { id: "man-round", type: "number", min: "1", value: pastRoundDraft.round, oninput: function (e) { pastRoundDraft.round = e.target.value; } })),
        h("label", { class: "field", for: "man-text" }, "Games", h("textarea", { id: "man-text", placeholder: "fork2020, UpGoerFive, 1-0, https://lichess.org/abc123\njcarmody vs fwcj68 0.5-0.5 https://lichess.org/xyz789", oninput: function (e) { pastRoundDraft.text = e.target.value; } }, pastRoundDraft.text)),
        h("div", { class: "row" }, h("button", { class: "ghost", disabled: busy, onclick: savePastRoundByHand }, "Save round"))))
  ];
  return h("div", { class: "stack" }, kids);
}

/* One pairing in a list. With showEditors it has the result and game-link editors (and the forfeit re-pairing checkboxes); without, it is a read-only row. */
function pairingRow(p, i, showEditors, extra) {
  var coloured = !!p.whiteId, nameA = coloured ? p.whiteName : p.challengerName, rankA = coloured ? p.whiteRank : p.challengerRank;
  var nameB = coloured ? p.blackName : p.targetName, rankB = coloured ? p.blackRank : p.targetRank;
  var meta = function () {
    var t = p.source === "manual" || p.source === "repairing" ? "Set by the moderator." : gameChallengerName(p) + " challenged " + gameTargetName(p) + (p.choice ? " (their " + ordinal(p.choice) + " choice)." : ".");
    if (showEditors && p.repeatRound) t += " Repeat of round " + p.repeatRound + ".";
    return t;
  };
  var hl = !showEditors && p.repeatRound;
  return h("li", { style: hl ? "background:var(--draw-bg);border-radius:6px;padding:6px 8px" : "" },
    h("div", { class: "matchup" }, h("span", { class: "meta num", text: "Pairing " + (i + 1) + "  " }), h("b", { text: nameA }), " (#" + rankA + ") vs ", h("b", { text: nameB }), " (#" + rankB + ")",
      showEditors && coloured ? [" ", h("button", { class: "small-button" + (readResult(p.result).kind ? " inactive" : ""), disabled: busy, "aria-disabled": readResult(p.result).kind ? "true" : "false", title: readResult(p.result).kind ? "Colors can only be swapped before a result is entered." : "", onclick: function () { swapGameColors(i); } }, "Swap Colors")] : null,
      hl ? [" ", chip("Repeat of round " + p.repeatRound, "bye")] : null,
      p.source === "manual" ? [" ", chip("Manual", "")] : null,
      p.source === "repairing" ? [" ", chip("Re-pairing", "")] : null,
      h("div", { class: "meta", text: meta() })),
    showEditors ? h("input", { type: "text", class: "url-input", id: "sched-" + i, placeholder: "Scheduled (UTC), e.g. 2026-12-14 18:00", value: p.scheduled ? new Date(p.scheduled).toISOString().slice(0, 16).replace("T", " ") : "", "aria-label": "Scheduled time (UTC) for pairing " + (i + 1), disabled: busy,
      onchange: function (e) { saveGameScheduled(i, e.target.value.trim()); } }) : null,
    showEditors ? h("select", { class: "compact-select", id: "res-" + i, "aria-label": "Result for pairing " + (i + 1), disabled: busy,
      onchange: function (e) { saveGameResult(i, e.target.value); } },
      RESULT_OPTIONS.map(function (o) { return h("option", { value: o[0], selected: o[0] === normalizeResult(p.result) }, o[1]); })) : null,
    showEditors ? h("input", { type: "url", class: "url-input", id: "url-" + i, placeholder: "Game URL, e.g. https://lichess.org/...", value: p.link || "", "aria-label": "Game URL for pairing " + (i + 1), disabled: busy,
      onchange: function (e) { saveGameLink(i, e.target.value.trim()); } }) : null,
    showEditors && readResult(p.result).forfeit ? h("div", { class: "eligrow", style: "display:flex;flex-direction:column;gap:4px;margin-top:6px" },
      h("div", { class: "meta", text: "Make either player eligible for a new pairing?" }),
      [["black", p.blackName, p.blackEligible], ["white", p.whiteName, p.whiteEligible]].map(function (x) {
        return h("label", { style: "display:flex;gap:8px;align-items:center;font-size:.95em" },
          h("input", { type: "checkbox", checked: !!x[2], disabled: busy, onchange: function (e) { setEligibleForNewPairing(i, x[0], e.target.checked); } }),
          "Make " + x[1] + " eligible for a new pairing");
      })) : null,
    extra || null);
}

/* Marks one player of a forfeited game as eligible (or not) for a new pairing. Saved on the game as blackEligible / whiteEligible. */
function setEligibleForNewPairing(i, side, on) {
  var saved = pairingsDocs.find(function (x) { return x.round === round(); });
  if (!saved) return;
  act(async function () {
    var pairs = (saved.pairs || []).map(function (p) { return Object.assign({}, p); });
    if (!pairs[i]) throw new Error("That game is no longer in the pairings.");
    pairs[i][side + "Eligible"] = !!on;
    await db.doc("pairings/round-" + round()).update({ pairs: pairs });
  }, on ? "Marked eligible for a new pairing." : "No longer marked eligible.");
}

/* Players eligible for a re-pairing: those the moderator made eligible after a forfeit, plus anyone on the ladder who has no game
   (and isn't on a bye). Players already given a re-pairing are left out. */
function playersEligibleForNewPairing(saved) {
  var pairs = (saved && saved.pairs) || [], used = {}, out = [], seen = {}, inGame = {}, d = challengeState();
  pairs.forEach(function (p) { inGame[p.blackId] = 1; inGame[p.whiteId] = 1; });
  pairs.forEach(function (p) { if (p.source === "repairing") { used[p.blackId] = 1; used[p.whiteId] = 1; } });
  var byes = (saved && saved.byes) || [];
  players().forEach(function (q) {
    if (!inGame[q.id] && byes.indexOf(q.id) < 0 && !used[q.id] && !seen[q.id]) { seen[q.id] = 1; out.push({ id: q.id, name: q.name, immune: isImmune(q, d), unpaired: true }); }
  });
  pairs.forEach(function (p) {
    if (!readResult(p.result).forfeit) return;
    [["black", p.blackEligible], ["white", p.whiteEligible]].forEach(function (x) {
      var id = p[x[0] + "Id"];
      if (x[1] && !used[id] && !seen[id]) { seen[id] = 1; out.push({ id: id, name: p[x[0] + "Name"], immune: isImmune(players()[indexOf(id)] || {}, d) }); }
    });
  });
  return out;
}

/* The two players chosen for a new pairing, and whether the section is open. The saved game is marked source: "repairing". */
var newPairingPick = { x: "", y: "" }, newPairingOpen = false;

/* Adds a moderator-made new pairing between the two chosen eligible players, marked source "repairing" in the saved games. */
function addNewPairing(saved) {
  var x = newPairingPick.x, y = newPairingPick.y;
  act(async function () {
    var el = playersEligibleForNewPairing(saved);
    var has = function (id) { return el.some(function (e) { return e.id === id; }); };
    if (!x || !y || x === y) throw new Error("Choose two different players.");
    if (!has(x) || !has(y)) throw new Error("Both players must be eligible for a new pairing.");
    var ix = indexOf(x), iy = indexOf(y);
    var hi = ix <= iy ? x : y, lo = ix <= iy ? y : x;
    var pairs = (saved.pairs || []).map(function (p) { return Object.assign({}, p); });
    var game = { targetId: hi, challengerId: lo, targetName: playerNameById(hi), challengerName: playerNameById(lo), targetRank: indexOf(hi) + 1, challengerRank: indexOf(lo) + 1, result: "", link: "", source: "repairing" };
    pairs.push(Object.assign(game, colorFields(game, round())));
    await db.doc("pairings/round-" + round()).update({ pairs: pairs, nextLadder: null });
    newPairingPick = { x: "", y: "" };
  }, "New pairing added.");
}

/* The collapsible "Manual Re-pairing" section: pick two eligible players and add a new pairing. */
function manualRepairingSection(saved) {
  var el = playersEligibleForNewPairing(saved);
  if (!el.length) return null;
  var sel = function (key, label) {
    return h("label", { class: "field" }, label,
      h("select", { class: "compact-select", disabled: busy, onchange: function (e) { newPairingPick[key] = e.target.value; } },
        h("option", { value: "" }, "Choose a player"),
        el.map(function (e) { return h("option", { value: e.id, selected: newPairingPick[key] === e.id }, e.name + " (#" + (indexOf(e.id) + 1) + ")" + (e.immune ? " (immune)" : "")); })));
  };
  return h("details", { class: "round-details", open: newPairingOpen, ontoggle: function (e) { if (e.target === e.currentTarget) newPairingOpen = e.target.open; } },
    h("summary", { text: "Manual Re-pairing" }),
    h("div", { style: "display:flex;flex-direction:column;gap:8px;padding-top:8px" },
    h("p", { class: "small muted", text: "Eligible for a new pairing: " + el.map(function (e) { return e.name + (e.immune ? " (immune)" : "") + (e.unpaired ? " (no game)" : ""); }).join(", ") + ". Colors are decided when the game is added (the lower ranked player is treated as the challenger). The new game is added at the bottom of the list." }),
    el.length > 1 ? h("div", { class: "row" }, sel("x", "First player"), sel("y", "Second player"),
      h("button", { class: "ghost", disabled: busy, onclick: function () { addNewPairing(saved); } }, "Add New Pairing"))
      : h("p", { class: "small muted", text: "Another eligible player is needed to make a pairing." })));
}

/* Keeps the opponent chosen in a dropdown if it is still on offer, otherwise the first one on offer ("" if none). Remembers the choice under key. */
function chosenOpponentFor(key, opts) {
  var pickId = chosenOpponent[key] && opts.some(function (q) { return q.id === chosenOpponent[key]; }) ? chosenOpponent[key] : (opts[0] && opts[0].id) || "";
  chosenOpponent[key] = pickId;
  return pickId;
}

/* The options of an opponent dropdown for one player. Each is tagged when it repeats a recent game or the opponent is already paired. */
function opponentChoiceOptions(playerId, opts, pickId, partner) {
  return opts.map(function (q) {
    var rr = recentPairingRounds().get(pairingKey(playerId, q.id)), tag = (playedLastRoundTogether(playerId, q.id) ? " (played last round)" : rr ? " (repeat of round " + rr + ")" : "") + (partner[q.id] ? " (currently paired with " + partner[q.id] + ")" : "");
    return h("option", { value: q.id, selected: q.id === pickId }, "#" + (indexOf(q.id) + 1) + "  " + q.name + tag);
  });
}

/* Players a challenger asked for who can be offered in a manual pairing. Players already in a pairing are included. */
function offerableOpponents(cid, dNow, byes, banned, exclude) {
  var ps = players(), pos = indexOf(cid);
  var asked = dNow.challenges.filter(function (c) { return c.challengerId === cid; }).map(function (c) { return c.targetId; });
  return ps.filter(function (q, j) {
    if (j >= pos || asked.indexOf(q.id) < 0 || q.id === exclude) return false;
    if (isImmune(q, dNow) || byes.includes(q.id)) return false;
    return !(banned || []).some(function (f) { return (f.challengerId === cid && f.targetId === q.id) || (f.challengerId === q.id && f.targetId === cid); });
  });
}

/* Runs the pairing algorithm again with some pairs fixed (forced) or ruled out (banned), and adds it as a new attempt. */
function addPairingAttempt(forced, banned) {
  lastAttemptNumber++;
  pairingAttempts.push({ n: lastAttemptNumber, res: computePairings(challengeState(), forced, banned) });
  render();
}

var reselectOpenFor = {};

/* The Reselect and Remove buttons under a pairing in an attempt, and the picker used to choose someone else for the challenger. */
function adjustPairing(att, p, i, dNow, partner, banned) {
  var key = "rs:" + att.n + ":" + i, forced = att.res.forced || [];
  if (!reselectOpenFor[key]) {
    return h("div", { class: "row space-above-small" },
      h("button", { class: "ghost", disabled: busy, onclick: function () { reselectOpenFor[key] = true; render(); } }, "Reselect"),
      h("button", { class: "ghost", disabled: busy, onclick: function () {
        var f = forced.filter(function (x) { return !((x.challengerId === p.challengerId && x.targetId === p.targetId) || (x.challengerId === p.targetId && x.targetId === p.challengerId)); });
        addPairingAttempt(f, banned.concat([{ challengerId: p.challengerId, targetId: p.targetId }]));
      } }, "Remove this pairing"));
  }
  var opts = offerableOpponents(p.challengerId, dNow, att.res.byes, banned, p.targetId);
  var pickId = chosenOpponentFor(key, opts);
  if (!opts.length) return h("div", { class: "row space-above-small" }, h("span", { class: "muted small", text: "None of the other players " + p.challengerName + " challenged can be offered (they are immune or on a bye)." }),
    h("button", { class: "ghost", onclick: function () { reselectOpenFor[key] = false; render(); } }, "Cancel"));
  return h("div", { class: "row space-above-small" },
    h("label", { class: "field", for: "man-" + key }, "Pair " + p.challengerName + " with",
      h("select", { id: "man-" + key, onchange: function (e) { chosenOpponent[key] = e.target.value; } },
        opponentChoiceOptions(p.challengerId, opts, pickId, partner))),
    h("button", { class: "ghost", disabled: busy, onclick: function () {
      var t = chosenOpponent[key];
      var f = forced.filter(function (x) { return x.challengerId !== p.challengerId && x.targetId !== p.challengerId && x.challengerId !== t && x.targetId !== t; }).concat([{ challengerId: p.challengerId, targetId: t }]);
      reselectOpenFor[key] = false;
      addPairingAttempt(f, banned);
    } }, "Pair and run again"),
    h("button", { class: "ghost", onclick: function () { reselectOpenFor[key] = false; render(); } }, "Cancel"));
}

/* One pairing attempt: its pairings, the players who challenged but were not paired, byes, and the Save This Set button. */
function attemptSection(att, saved, isLast) {
  var res = att.res, ps = players(), dNow = challengeState(), partner = {}, banned = res.banned || [];
  res.pairs.forEach(function (p) { partner[p.targetId] = p.challengerName; partner[p.challengerId] = p.targetName; });
  var kids = [];
  kids.push(res.pairs.length
    ? h("ol", { class: "feed" }, res.pairs.map(function (p, i) { return pairingRow(p, i, false, att.manual ? null : adjustPairing(att, p, i, dNow, partner, banned)); }))
    : h("p", { class: "muted", text: "No pairs in this set." }));
  if (res.unpaired.length) {
    kids.push(h("h3", { text: "Sent a challenge but not paired" }));
    res.unpaired.forEach(function (u) {
      var key = att.n + ":" + u.id, uPos = indexOf(u.id);
      var opts = offerableOpponents(u.id, dNow, att.res.byes, banned, null);
      var pickId = chosenOpponentFor(key, opts);
      kids.push(h("div", { class: "preview", style: "border-left:4px solid var(--warn)" },
        h("b", { text: u.name + " (#" + u.rank + ") did not get a pairing" }),
        h("span", { text: "Challenged: " + (u.choices.length ? u.choices.join(", ") : "nobody") }),
        h("span", { text: "Challenged by: " + (u.by.length ? u.by.join(", ") : "nobody") }),
        h("span", { class: "muted", text: "Why: " + u.reasons.join("; ") + "." }),
        opts.length ? h("div", { class: "row" },
          h("label", { class: "field", for: "man-" + key }, "Pair " + u.name + " with",
            h("select", { id: "man-" + key, onchange: function (e) { chosenOpponent[key] = e.target.value; } },
              opponentChoiceOptions(u.id, opts, pickId, partner))),
          h("button", { class: "ghost", disabled: busy, onclick: function () {
            var f = att.res.forced.filter(function (x) { return x.challengerId !== u.id && x.targetId !== u.id && x.challengerId !== chosenOpponent[key] && x.targetId !== chosenOpponent[key]; }).concat([{ challengerId: u.id, targetId: chosenOpponent[key] }]);
            addPairingAttempt(f, banned);
          } }, "Pair and run again")) : h("span", { class: "muted", text: "None of the players they challenged can be offered (they are immune or on a bye)." })));
    });
  }
  if (res.byes.length) kids.push(h("p", { class: "small muted", text: "On a bye: " + res.byes.map(playerNameById).join(", ") + "." }));
  if (res.others.length) kids.push(h("p", { class: "small muted", text: "No challenge, not paired: " + res.others.map(playerNameById).join(", ") + "." }));
  if (confirmKey === "savepair-" + att.n) kids.push(confirmBox("Replace the pairings already saved for round " + round() + " with attempt " + att.n + "? The other sets are discarded. Any results and game links already recorded for this round will be lost.", "Save this set", function () { savePairings(att); }));
  else kids.push(h("div", { class: "row" }, h("button", { disabled: busy, onclick: function () { if (saved) ask("savepair-" + att.n); else savePairings(att); } }, "Save this set")));
  return h("details", { open: openAttempts.has(att.n) || (isLast && !openAttempts.has("closed-" + att.n)), ontoggle: function (e) {
      if (e.target.open) { openAttempts.add(att.n); openAttempts.delete("closed-" + att.n); } else { openAttempts.delete(att.n); openAttempts.add("closed-" + att.n); }
    } },
    h("summary", { text: "Pairings Attempt " + att.n + (att.manual ? " (Manual)" : "") + " (" + res.pairs.length + (res.pairs.length === 1 ? " game" : " games") + (res.unpaired.length ? ", " + res.unpaired.length + " not paired" : "") + ")" }),
    h("div", { style: "display:flex;flex-direction:column;gap:10px;padding-top:8px" }, kids));
}

var openAttempts = new Set(), manualPairOpen = false, manualDraft = { challengerId: "", targetId: "" }, manualPairList = [];

/* Manual pairings only check for repeats: a game from the last three rounds is flagged, and a back-to-back rematch is refused. */
function manualPairing(c, t) {
  var ps = players(), ci = indexOf(c), ti = indexOf(t);
  return { targetId: t, challengerId: c, targetName: ps[ti].name, challengerName: ps[ci].name, targetRank: ti + 1, challengerRank: ci + 1, source: "manual", choice: null, repeatRound: recentPairingRounds().get(pairingKey(c, t)) || null };
}

/* Adds the chosen challenger and opponent to the manual list, after checking the choice is allowed. */
function addManualPairToList() {
  var c = manualDraft.challengerId, t = manualDraft.targetId;
  if (!c || !t) { toast("Choose both players.", true); return; }
  if (c === t) { toast("Choose two different players.", true); return; }
  if (manualPairList.some(function (m) { return m.challengerId === c || m.targetId === c || m.challengerId === t || m.targetId === t; })) { toast("A player can only be in one manual pairing.", true); return; }
  if (playedLastRoundTogether(c, t)) { toast(playerNameById(c) + " and " + playerNameById(t) + " played each other last round, so they can't be paired again yet.", true); return; }
  manualPairList.push({ challengerId: c, targetId: t });
  manualDraft = { challengerId: "", targetId: "" };
  render();
}

/* The collapsible "Manual Pairings" section: build a set of pairings by hand and add it as an attempt. */
function manualPairingsSection(d) {
  var ps = players();
  var used = new Set();
  manualPairList.forEach(function (m) { used.add(m.challengerId); used.add(m.targetId); });
  var opts = function (cur) {
    return [h("option", { value: "" }, "Choose a player")].concat(ps.filter(function (q) { return !used.has(q.id); }).map(function (q) {
      return h("option", { value: q.id, selected: q.id === cur }, "#" + (indexOf(q.id) + 1) + "  " + q.name);
    }));
  };
  var kids = [
    h("p", { class: "small muted", text: "Enter games by hand. Only repeats are checked: a repeat of a game from the last three rounds is highlighted, and a rematch of last round's game isn't allowed. Nothing else is checked, so reach, immunity and byes can be overridden. The first player is the challenger (white)." }),
    h("div", { class: "row" },
      h("label", { class: "field", for: "mp-c" }, "Challenger", h("select", { id: "mp-c", onchange: function (e) { manualDraft.challengerId = e.target.value; } }, opts(manualDraft.challengerId))),
      h("label", { class: "field", for: "mp-t" }, "Opponent", h("select", { id: "mp-t", onchange: function (e) { manualDraft.targetId = e.target.value; } }, opts(manualDraft.targetId))),
      h("button", { class: "ghost", disabled: busy, onclick: addManualPairToList }, "Add Pairing"))
  ];
  if (manualPairList.length) {
    kids.push(h("ul", { class: "feed" }, manualPairList.map(function (m, i) {
      var o = manualPairing(m.challengerId, m.targetId);
      return h("li", { style: o.repeatRound ? "background:var(--draw-bg);border-radius:6px;padding:6px 8px" : "" },
        h("div", { class: "matchup" }, h("b", { text: o.challengerName }), " (#" + o.challengerRank + ") vs ", h("b", { text: o.targetName }), " (#" + o.targetRank + ")", o.repeatRound ? [" ", chip("Repeat of round " + o.repeatRound, "bye")] : null),
        h("button", { class: "link", onclick: function () { manualPairList.splice(i, 1); render(); } }, "Remove"));
    })));
    kids.push(h("div", { class: "row" },
      h("button", { disabled: busy, onclick: function () {
        var pairs = manualPairList.map(function (m) { return manualPairing(m.challengerId, m.targetId); }).sort(function (x, y) { return x.challengerRank - y.challengerRank; });
        var inSet = new Set(); pairs.forEach(function (q) { inSet.add(q.targetId); inSet.add(q.challengerId); });
        var byes = players().filter(function (q) { return d.byeRequests.has(q.id); }).map(function (q) { return q.id; });
        lastAttemptNumber++;
        pairingAttempts.push({ n: lastAttemptNumber, manual: true, res: { pairs: pairs, unpaired: [], byes: byes, others: [], forced: manualPairList.map(function (m) { return { challengerId: m.challengerId, targetId: m.targetId }; }) } });
        manualPairList = [];
        render();
      } }, "Add as a Set"),
      h("button", { class: "ghost", onclick: function () { manualPairList = []; render(); } }, "Clear List")));
  }
  return h("details", { open: manualPairOpen, ontoggle: function (e) { manualPairOpen = e.target.open; } },
    h("summary", { text: "Manual Pairings" }), h("div", { style: "display:flex;flex-direction:column;gap:10px;padding-top:8px" }, kids));
}

/* Moderator Tools "Run Pairings" section: run the algorithm, review the attempts, and save one as the round's pairings. */
function runPairingsSection(d) {
  var saved = pairingsDocs.find(function (x) { return x.round === round(); });
  var nChal = new Set(d.challenges.map(function (c) { return c.challengerId; })).size;
  var kids = [
    colorSettingsBlock(),
    h("details", {},
      h("summary", { text: "How Pairings Are Chosen" }),
      h("ul", { class: "rules-list" },
        h("li", { text: "Players who requested a bye are not paired." }),
        h("li", { text: "Only requested challenges are paired. Nobody is given an opponent they didn't ask for." }),
        h("li", { text: "Players rank their challenges. Each gets their highest choice that is still available." }),
        h("li", { text: "Players who earned immunity are handled first, higher ranked first, even if they waived it. So an immune player gets a contested opponent unless a higher ranked immune player wants the same one. Everyone else follows from the top of the ladder down." }),
        h("li", { text: "A player whose immunity is still active can't be paired as the challenged player. A player who waived it can be, but only if none of their own challenges is available." }),
        h("li", { text: "New players (not on last round's starting ladder) may be paired with anyone above them." }),
        h("li", { text: "Two players can't be paired twice in a row. They can meet again once one of them has played someone else." }),
        h("li", { text: "Pairings from the last three rounds are avoided when another option exists. A repeat is highlighted." }),
        h("li", { text: "A player who challenged but got no pairing is listed with who they challenged and who challenged them. You can pick an opponent for them and run again with that pairing fixed. Each run is a new set below the others, and saving one set discards the rest." }))),
    h("p", { class: "small muted", text: nChal + (nChal === 1 ? " player has" : " players have") + " challenged this round." + (pairingAttempts.length ? " Run again to include later changes." : saved ? " Pairings are saved for this round." : "") })
  ];
  var btns = [h("button", { class: pairingAttempts.length ? "ghost" : "", disabled: busy, onclick: function () {
    lastAttemptNumber = 1; pairingAttempts = [{ n: 1, res: computePairings(challengeState(), []) }]; chosenOpponent = {}; openAttempts = new Set(); confirmKey = null; render();
  } }, pairingAttempts.length || saved ? "Run pairings again" : "Run pairings")];
  if (pairingAttempts.length) btns.push(h("button", { class: "ghost", onclick: function () { pairingAttempts = []; confirmKey = null; render(); } }, "Discard sets"));
  if (saved) {
    if (confirmKey === "clearpair") kids.push(confirmBox("Clear the pairings and results saved for round " + round() + "? Challenges and bye requests stay.", "Clear pairings", function () {
      var r = round();
      act(async function () { await db.doc("pairings/round-" + r).delete(); pairingAttempts = []; }, "Pairings cleared for round " + r + ".");
    }, true));
    else btns.push(h("button", { class: "ghost", disabled: busy, onclick: function () { ask("clearpair"); } }, "Clear pairings"));
  }
  kids.push(h("div", { class: "row" }, btns));
  kids.push(manualPairingsSection(d));

  if (pairingAttempts.length) {
    pairingAttempts.forEach(function (att, i) { kids.push(attemptSection(att, saved, i === pairingAttempts.length - 1)); });
    return h("div", { class: "stack" }, kids);
  }
  if (saved) kids.push(h("p", { class: "small muted", text: "Pairings are saved for this round. They and their results are in the Current Round tab above." }));
  return h("div", { class: "stack" }, kids);
}

/* The link for one Moderator Tools section: #players on moderator.html, #tools-players inside the artifact. */
function moderatorSubtabHash(key) { return "#" + (PAGE === "all" ? "tools-" : "") + key; }

/* The sections of Moderator Tools that exist right now, as [key, title], in order. Before a ladder exists only the Starting Workbook, Export/Restore
   and (on the site) Moderators sections have anything in them. */
function moderatorSubtabList() {
  var all = [["current-round", "Current Round"], ["players", "Add/Remove a Player"], ["inactive", "Inactive Players"], ["pairings", "Run Pairings"],
    ["cards", "Yellow and Red Cards"], ["past-rounds", "Past Rounds"], ["workbook", "Starting Workbook"], ["export", "Export/Restore"]]
    .concat(PLATFORM.extraModeratorSections().map(function (x) { return [x[0], x[1]]; }));
  return all.filter(function (x) { return ladder || x[0] === "workbook" || x[0] === "export" || x[0] === "moderators"; });
}

/* Reads #current-round, #players ... (#tools-current-round, #tools-players ... in the artifact) from the page address. */
function moderatorTargetFromHash(hash) {
  if (PAGE !== "all" && PAGE !== "moderator") return null;
  var m = /^#(?:tools-)?([a-z-]+)$/.exec(hash); if (!m || (PAGE === "all") !== /^#tools-/.test(hash)) return null;
  return MODERATOR_SUBTAB_KEYS.indexOf(m[1]) >= 0 ? { tab: "org", sub: m[1] } : null;
}
var MODERATOR_SUBTAB_KEYS = ["current-round", "players", "inactive", "pairings", "cards", "past-rounds", "workbook", "export", "moderators"];
HASH_READERS.push(moderatorTargetFromHash);

/* Moderator Tools, block 1: the Starting Workbook section (choose the file, import Player Info, import the ladder). */
function startingWorkbookBlocks() {
  var synced = ladder && ladder.lastImportedAt ? new Date(ladder.lastImportedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : null;
  return [
    h("div", { class: "stack" },
      h("h3", { text: "Starting Workbook" }),
      h("p", { class: "small muted", text: "Choose an Excel (.xlsx) file laid out like the original ladder sheet: a LADDER tab, Round tabs and a Player Info tab. It is only read as a starting point, and nothing is imported until you press one of the import buttons. Use File, Download, Microsoft Excel in Google Sheets to get the file." }),
      h("label", { class: "field", for: "book-in" }, "Excel workbook", h("input", { id: "book-in", type: "file", accept: ".xlsx,.xlsm,.xls", onchange: chooseStartingWorkbook })),
      startingWorkbook ? h("p", { class: "small" }, "Loaded " + startingWorkbook.name + ". Tabs: " + startingWorkbook.wb.SheetNames.length + ".") : h("p", { class: "small muted", text: "No workbook chosen yet." })),
    h("div", { class: "stack" },
      h("h3", { text: "Player Info" }),
      h("p", { class: "small muted", text: "Fills each player's start date, availability and preferred time control from the Player Info tab, including withdrawn players (anyone not on the ladder). Availability and time control are only filled where the player's profile is still empty." }),
      h("div", { class: "row" }, h("button", { class: "ghost", disabled: busy || !startingWorkbook, onclick: importPlayerInfoFromWorkbook }, "Import Player Info"))),
    h("div", { class: "stack" },
      h("p", { class: "small muted", text: "Imports Ranking, Username and Immunity from " + LADDER_TAB.label + " as a starting point. " + (synced ? "Last imported " + synced + "." : "Not imported yet.") }),
      !startingWorkbook ? h("p", { class: "small warn-text", text: "Choose the workbook above first." }) : null,
      confirmKey === "importladder"
        ? confirmBox("Import the ladder from the workbook now? Ranks and immunity are replaced by what the workbook says.", "Import now", importLadderFromWorkbook)
        : h("div", { class: "row" }, h("button", { disabled: busy || !startingWorkbook, onclick: function () { ask("importladder"); } }, "Import Ladder from Workbook")))
  ];
}

/* Moderator Tools, block 2: "Or Paste Rows" (rows copied from a sheet), with the preview and the Load/Replace buttons. */
function ladderFileImportBlock() {
  var imp = pendingLadderImport, wd = imp && imp.withdrawn || [], startCount = imp ? Object.keys(imp.starts || {}).length : 0;
  var rowsInfo = imp
    ? h("div", { class: "preview" },
        h("b", { text: (imp.sample ? "Example ladder: " : "Found ") + imp.players.length + " players on the ladder" + (wd.length ? " and " + wd.length + " withdrawn" : "") }),
        h("span", { text: imp.players.slice(0, 3).map(function (p, i) { return "#" + (i + 1) + " " + p.name; }).join(", ") + (imp.players.length > 3 ? ", ..." : "") }),
        wd.length ? h("span", { text: "Withdrawn (not on the ladder): " + wd.map(function (p) { return p.name; }).join(", ") + "." }) : null,
        startCount ? h("span", { text: "Start dates found for " + startCount + (startCount === 1 ? " player." : " players.") }) : null,
        imp.dups.length ? h("span", { class: "warn-text", text: "Repeated names: " + imp.dups.join(", ") + ". Each is kept as its own player." }) : null,
        confirmKey === "loadladder"
          ? confirmBox(ladder ? "Replace the current ladder? Ranks and immunity are overwritten." : "Load this ladder?", "Load ladder", loadImportedLadder)
          : h("div", { class: "row" }, h("button", { disabled: busy, onclick: function () { ask("loadladder"); } }, ladder ? "Replace ladder" : "Load ladder"),
              h("button", { class: "ghost", onclick: function () { pendingLadderImport = null; render(); } }, "Discard")))
    : null;
  return h("div", { class: "stack" },
    h("h3", { text: "Or Paste Rows" }),
    h("p", { class: "small muted", text: "Paste rows straight from your sheet with the columns Rank, Name and, if you like, Immune (yes or no) and Start Date (YYYY-MM-DD or day/month/year). Enter W as the Rank for a withdrawn player: they are left off the ladder, and get a profile marked withdrawn with their start date. A start date also fills in that player's profile. Without a Rank column, the order of the rows is the ranking." }),
    h("label", { class: "field", for: "paste-in" }, "Rows from your sheet",
      h("textarea", { id: "paste-in", placeholder: "Rank\tName\tImmune\tStart Date\n1\tJordan Reyes\tno\t2025-11-18\nW\tSam Okafor\t\t2025-11-18", oninput: function (e) { pastedLadderText = e.target.value; } }, pastedLadderText)),
    h("div", { class: "row" },
      h("button", { class: "ghost", onclick: previewPastedLadder, disabled: busy }, "Read pasted rows"),
      !ladder ? h("button", { class: "link", onclick: useExampleLadder }, "Try an example ladder") : null),
    ladderImportError ? h("p", { class: "warn-text small", text: ladderImportError }) : null,
    rowsInfo);
}

/* Moderator Tools, block 3: the Current Round section, as three separate blocks (panels): Round N (Start Next Round, Clear All Challenges, Challenge Reach),
   Pairings and Results, and Challenge and Scheduling Deadlines (the cutoff and game deadline editors). */
function currentRoundBlocks(d) {
  var sd = reachDraft || { challengeReach: challengeReach() };
  var roundActions = h("div", { class: "stack" },
    confirmKey === "round"
      ? h("div", { class: "stack" }, nextRoundCutoffField(), confirmBox((function () {
          var sv = pairingsDocs.find(function (x) { return x.round === round(); });
          if (!sv) return "Start round " + (round() + 1) + "? You haven't saved pairings for this round, so no results are applied. Bye requests and all challenges are cleared." + inactivityNote() + expiringCardsNote();
          return "Start round " + (round() + 1) + "? The new ladder from the applied results becomes the current ladder." + " Bye requests and all challenges are cleared." + inactivityNote() + expiringCardsNote();
        })(), "Start round " + (round() + 1), startNextRound))
      : confirmKey === "clearall"
      ? confirmBox("Clear all " + challenges.length + (challenges.length === 1 ? " challenge" : " challenges") + " for round " + round() + "? Bye requests stay.", "Clear all challenges", function () {
          act(async function () {
            for (var i = 0; i < challenges.length; i++) await db.doc("challenges/" + challenges[i].id).delete();
            confirmKey = null;
          }, "All challenges for round " + round() + " are cleared.");
        }, true)
      : h("div", { class: "row" },
          h("button", { class: "ghost", disabled: busy, onclick: confirmStartNextRound }, "Start next round"),
          h("button", { class: "ghost", disabled: busy || !challenges.length, onclick: function () { ask("clearall"); } }, "Clear all challenges"),
          h("div", { style: "display:flex;flex-direction:column;gap:4px;width:100%" },
            h("label", { for: "set-jump", style: "font-weight:600", text: "Edit Challenge Reach (spots a player may challenge up)" }),
            h("div", { class: "small muted", text: "Currently at " + (players().length ? Math.min(100, Math.round(challengeReach() / players().length * 100)) : 0) + "% of the " + players().length + " players on the ladder." }),
            h("div", { style: "display:flex;gap:8px;align-items:center" },
              h("input", { id: "set-jump", type: "number", min: "1", value: sd.challengeReach, style: "width:6em;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:9px 10px", oninput: function (e) { reachDraft = { challengeReach: e.target.value }; } }),
              h("button", { class: "ghost", disabled: busy, onclick: saveChallengeReach }, "Save")))));
  return [
    h("section", { class: "panel", "aria-label": "Round " + round() }, h("h2", { text: "Round " + round() }), roundActions),
    h("section", { class: "panel", "aria-label": "Pairings and Results" }, h("h2", { text: "Pairings and Results" }), pairingsAndResultsSection()),
    h("section", { class: "panel", "aria-label": "Challenge and Scheduling Deadlines" }, h("h2", { text: "Challenge and Scheduling Deadlines" }), challengeCutoffEditor())];
}

/* The whole Moderator Tools tab, as a list of blocks: the top block (warnings and the row of subtabs), then the chosen section in its own block (Current Round is three).
   The sections are built by the functions above or elsewhere. Before a ladder exists the Starting Workbook section opens first. */
function moderatorToolsView(d) {
  var parts = [h("h2", { text: "Moderator Tools" })];
  var secs = {};
  function put(k, el) { secs[k] = (secs[k] || []).concat([el]); }
  var uiw = unsavedInactivityWarning(); if (uiw) parts.push(uiw);
  var cew = expiringCardsWarning(); if (cew) parts.push(cew);
  parts.push(h("p", { class: "small muted", text: PLATFORM.text.moderatorOnlyNote }));

  startingWorkbookBlocks().forEach(function (el) { put("workbook", el); });
  put("workbook", ladderFileImportBlock());
  put("export", exportBlock());
  PLATFORM.extraModeratorSections().forEach(function (x) { put(x[0], x[2]); });

  if (ladder) {
    put("players", addRemovePlayerSection());
    put("inactive", inactiveSection(d));
    put("pairings", runPairingsSection(d));
    put("cards", cardsSection());
    put("past-rounds", pastRoundsToolsSection());
    secs["current-round"] = currentRoundBlocks(d);
  }
  var list = moderatorSubtabList();
  var cur = currentSubtab("org", list, ladder ? "current-round" : "workbook");
  parts.push(subtabControl("org", list, cur, moderatorSubtabHash, "Moderator Tools sections"));
  var top = h("section", { class: "panel", "aria-label": "Moderator Tools" }, parts);
  var body = cur === "current-round" ? secs[cur] : [h("section", { class: "panel", "aria-label": (list.filter(function (x) { return x[0] === cur; })[0] || [0, "Moderator Tools"])[1] }, secs[cur] || [])];
  return [top].concat(body);
}

/* Shown instead of the tools to anyone who is not (or is not currently viewing as) a moderator. */
function moderatorsOnlyPanel() {
  return h("section", { class: "panel", "aria-label": "Moderator Tools" }, h("h2", { text: "Moderator Tools" }),
    h("p", { class: "muted", text: isModerator ? "You are viewing as a player. Switch to Moderator view above to use the tools." : "These tools are only for moderators." }),
    h("a", { href: tabUrl("pairings") }, "Back to the ladder"));
}

TAB_VIEWS.org = function (d) { return viewingAsModerator ? moderatorToolsView(d) : [moderatorsOnlyPanel()]; };
