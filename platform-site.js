/* platform-site.js - What is different on the GitHub site: Firebase for the data, Google sign-in for moderators (the moderators list in Firestore),

   Lichess login so players prove who they are, Lichess checks of usernames and Classical ratings. Shared code reaches this file only through PLATFORM. */

"use strict";



var CFG = window.CHESS_LADDER_CONFIG || {};

var auth = null, me = null, moderatorRows = [], isOwner = false, moderatorListUnsubs = [], moderatorEmailDraft = "";
var currentModeratorRows = [], olderModeratorRows = [];   /* the moderators collection, and admins, the collection it used to be called */

var realOwner = false, adminPick = null, lichessUser = null, ratings = {}, ratingsKey = "", ratingsBusy = false;

canWrite = false; /* until the sign-in finishes */

try { adminPick = localStorage.getItem("chess-ladder-me"); } catch (e) {}

try { lichessUser = JSON.parse(localStorage.getItem("chess-ladder-lichess") || "null"); } catch (e) { lichessUser = null; }



/* ---------- Lichess login (proves who a player is) and Classical ratings ---------- */
/* The login uses Lichess OAuth with PKCE. It needs no app registration and no secret. No permissions are requested, the
   page only learns the account's username, then discards the token. */
var LI_CLIENT = (CFG && CFG.lichessClientId) || "ladder-4545-pages";

function b64url(buf) {
  var b = ""; new Uint8Array(buf).forEach(function (x) { b += String.fromCharCode(x); });
  return btoa(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomString(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); }

function redirectUri() { return location.origin + location.pathname; }

async function lichessLogin() {
  try {
    var verifier = randomString(48), state = randomString(16);
    var challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    sessionStorage.setItem("li-verifier", verifier); sessionStorage.setItem("li-state", state);
    location.href = "https://lichess.org/oauth?" + new URLSearchParams({
      response_type: "code", client_id: LI_CLIENT, redirect_uri: redirectUri(),
      code_challenge_method: "S256", code_challenge: challenge, state: state
    }).toString();
  } catch (e) { toast("Couldn't start the Lichess login in this browser.", true); }
}

async function finishLichessLogin() {
  var q = new URLSearchParams(location.search), code = q.get("code"), st = q.get("state");
  if (!code || !st) { if (q.get("error")) { history.replaceState(null, "", redirectUri() + location.hash); toast("Lichess login was cancelled.", true); } return; }
  var verifier = null, want = null;
  try { verifier = sessionStorage.getItem("li-verifier"); want = sessionStorage.getItem("li-state"); sessionStorage.removeItem("li-verifier"); sessionStorage.removeItem("li-state"); } catch (e) {}
  history.replaceState(null, "", redirectUri() + location.hash);
  if (!verifier || st !== want) { toast("The Lichess login didn't match. Try again.", true); return; }
  try {
    var tr = await fetch("https://lichess.org/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: code, code_verifier: verifier, redirect_uri: redirectUri(), client_id: LI_CLIENT }).toString() });
    var tj = await tr.json();
    if (!tj.access_token) throw new Error("no token");
    var ar = await fetch("https://lichess.org/api/account", { headers: { Authorization: "Bearer " + tj.access_token } });
    var aj = await ar.json();
    fetch("https://lichess.org/api/token", { method: "DELETE", headers: { Authorization: "Bearer " + tj.access_token } }).catch(function () {});
    if (!aj || !aj.username) throw new Error("no account");
    lichessUser = { id: playerIdFromUsername(aj.username), username: aj.username, at: Date.now() };
    try { localStorage.setItem("chess-ladder-lichess", JSON.stringify(lichessUser)); } catch (e) {}
    toast("Logged in as " + aj.username + ".");
  } catch (e) { toast("Couldn't confirm your Lichess account. Try again.", true); }
}

function lichessLogout() {
  lichessUser = null; playingAsId = null; confirmKey = null;
  try { localStorage.removeItem("chess-ladder-lichess"); } catch (e) {}
  render();
}

/* Who is "me": a moderator may pick anyone. Everyone else is whoever their Lichess login proves they are. */
function syncMe() {
  var li = lichessUser && indexOf(lichessUser.id) >= 0 ? lichessUser.id : null;
  playingAsId = isModerator ? (adminPick && indexOf(adminPick) >= 0 ? adminPick : li) : li;
}

/* Checks usernames against Lichess. Returns {lowercase name: official username}. Throws, naming the bad ones, if any
   name isn't a usable account, so callers can refuse to import anything. */
async function verifyLichess(names) {
  var uniq = [], seen = {};
  names.forEach(function (n) { var k = String(n).trim().toLowerCase(); if (!seen[k]) { seen[k] = 1; uniq.push(String(n).trim()); } });
  var bad = [], ok = {};
  var valid = uniq.filter(function (n) { if (/^[A-Za-z0-9_-]{2,30}$/.test(n)) return true; bad.push(n + " (not a possible Lichess username)"); return false; });
  var found = {};
  try {
    for (var i = 0; i < valid.length; i += 300) {
      var res = await fetch("https://lichess.org/api/users", { method: "POST", headers: { "Content-Type": "text/plain" }, body: valid.slice(i, i + 300).join(",") });
      if (!res.ok) throw new Error("status " + res.status);
      (await res.json()).forEach(function (u) { found[String(u.username || u.id).toLowerCase()] = u; });
    }
  } catch (e) { throw new Error("Couldn't reach Lichess to verify the usernames, so nothing was imported. Try again in a minute."); }
  valid.forEach(function (n) {
    var u = found[n.toLowerCase()];
    if (!u) bad.push(n + " (no such Lichess account)");
    else if (u.closed || u.disabled || u.tosViolation) bad.push(n + " (account is closed)");
    else ok[n.toLowerCase()] = u.username;
  });
  if (bad.length) throw new Error("Nothing was imported. These usernames aren't valid Lichess accounts: " + bad.join(", ") + ".");
  return ok;
}

function withOfficialNames(list, ok) {
  return list.map(function (p) { var o = ok[String(p.name).trim().toLowerCase()]; return o ? Object.assign({}, p, { name: o }) : p; });
}

function ratingTag(p) {
  var r = ratings[String(p.name).toLowerCase()];
  if (r === undefined) return "";
  if (!r || !r.r) return " (?)";
  return " (" + r.r + (r.prov ? "?" : "") + ")";
}

async function ensureRatings() {
  var names = players().map(function (p) { return String(p.name).toLowerCase(); });
  var key = names.join(",");
  if (!names.length || key === ratingsKey || ratingsBusy) return;
  var cached = null;
  try { cached = JSON.parse(localStorage.getItem("chess-ladder-ratings") || "null"); } catch (e) {}
  if (cached && cached.key === key && Date.now() - cached.at < 6 * 3600 * 1000) { ratings = cached.data; ratingsKey = key; render(); return; }
  ratingsBusy = true;
  try {
    var data = {};
    for (var i = 0; i < names.length; i += 300) {
      var res = await fetch("https://lichess.org/api/users", { method: "POST", headers: { "Content-Type": "text/plain" }, body: names.slice(i, i + 300).join(",") });
      if (!res.ok) throw new Error("rating lookup failed");
      (await res.json()).forEach(function (u) {
        var c = u.perfs && u.perfs.classical;
        data[String(u.username || u.id).toLowerCase()] = c ? { r: c.rating, prov: !!c.prov } : null;
      });
    }
    names.forEach(function (n) { if (!(n in data)) data[n] = null; });
    ratings = data; ratingsKey = key;
    try { localStorage.setItem("chess-ladder-ratings", JSON.stringify({ key: key, at: Date.now(), data: data })); } catch (e) {}
    render();
  } catch (e) { ratingsKey = key; }
  ratingsBusy = false;
}

/* ---------- sign-in, sheet, downloads ---------- */
function myUid() { return auth && auth.currentUser ? auth.currentUser.uid : null; }

function myEmail() { return me && me.email ? me.email.toLowerCase() : ""; }

function signIn() {
  auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(function (e) {
    if (e && e.code === "auth/popup-closed-by-user") return;
    toast(e && e.code === "auth/unauthorized-domain" ? "Add this site's address under Authentication, Settings, Authorized domains in Firebase." : ((e && e.message) || "Sign-in failed."), true);
  });
}

function accountBar() {
  if (!auth) return h("div", { class: "account-bar" });
  if (me && !me.isAnonymous) {
    return h("div", { class: "account-bar" }, h("span", { class: "muted", text: "Signed in as " + (me.displayName || me.email) + (isModerator ? (realOwner ? " (owner)" : " (moderator)") : " (not a moderator)") }),
      h("button", { class: "link", onclick: function () { auth.signOut(); } }, "Sign out"));
  }
  return h("div", { class: "account-bar" }, h("button", { class: "link", onclick: signIn }, "Moderator sign-in"));
}

function downloadShim() {
  return { save: function (o) {
    var blob = new Blob([o.data], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = o.filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    return Promise.resolve();
  } };
}

function moderatorsPanel() {
  var rows = moderatorRows.slice().sort(function (a, b) { return a.id < b.id ? -1 : 1; }).map(function (a) {
    return h("li", {}, h("div", { class: "matchup" }, h("b", { text: a.id }), h("div", { class: "meta", text: a.role === "owner" ? "Owner" : "Moderator" })),
      (isOwner && a.id !== myEmail()) ? h("button", { class: "link", disabled: busy, onclick: function () { removeModerator(a.id); } }, "Remove") : null);
  });
  return h("div", { class: "stack" },
    h("p", { class: "small muted", text: "Moderators see these tools and can change the ladder. Add the Google email address they sign in with." }),
    rows.length ? h("ul", { class: "feed" }, rows) : null,
    isOwner
      ? [h("label", { class: "field", for: "adm-email" }, "Moderator's Google email", h("input", { id: "adm-email", type: "email", style: "width:100%", value: moderatorEmailDraft, placeholder: "name@example.com", oninput: function (e) { moderatorEmailDraft = e.target.value; } })),
         h("div", { class: "row" }, h("button", { class: "ghost", disabled: busy, onclick: addModerator }, "Add moderator"))]
      : h("p", { class: "small muted", text: "Only an owner can add or remove moderators." }));
}

function addModerator() {
  var em = moderatorEmailDraft.trim().toLowerCase();
  if (!/^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(em)) { toast("Enter a valid email address.", true); return; }
  act(async function () { await db.doc("moderators/" + em).set({ role: "moderator", addedBy: myEmail(), at: Date.now() }); moderatorEmailDraft = ""; }, "Moderator added.");
}

function removeModerator(em) {
  act(async function () { await db.doc("moderators/" + em).delete(); await db.doc("admins/" + em).delete(); }, "Moderator removed.");
}

var PLATFORM = {
  name: "site",
  errorText: function (code) {
    if (code === "permission-denied") return "That isn't allowed. Reload the page and try again, or ask a moderator.";
    if (code === "unavailable" || code === "resource-exhausted") return "Too busy right now. Try again in a moment.";
    return null;
  },
  /* Every challenge and move carries the signed-in user's id, which the database rules check. */
  writerFields: function () { return { uid: myUid() }; },
  afterViewChange: function () { isOwner = realOwner && viewingAsModerator; syncMe(); },
  beforeRender: function () { syncMe(); ensureRatings(); },
  playingAsBar: playingAsBar,
  accountBar: accountBar,
  ratingTag: ratingTag,
  /* Usernames are checked against Lichess and saved under Lichess's own spelling. */
  officialName: async function (username) {
    var ok;
    try { ok = await verifyLichess([username]); } catch (e) { throw new Error(/Couldn't reach/.test(e.message) ? "Couldn't reach Lichess to check that username, so " + username + " wasn't added. Try again in a minute." : username + " isn't a valid Lichess account, so it wasn't added."); }
    return ok[username.toLowerCase()] || username;
  },
  withOfficialNames: async function (list) { return withOfficialNames(list, await verifyLichess(list.map(function (p) { return p.name; }))); },
  extraModeratorSections: function () { return [["moderators", "Moderators", moderatorsPanel()]]; },
  text: {
    dbMissingTitle: "Setup needed",
    dbMissingBody: "Fill in config.js with your Firebase project and Google API key. The README has the steps.",
    loadErrorBody: "Check your connection. If this keeps happening, the moderator should check the Firebase setup and security rules.",
    cannotWriteNote: null,
    moderatorOnlyNote: "Only moderators see this section.",
    choosePlayerPrompt: "Log in with Lichess above the tabs to see who you can challenge."
  }
};


/* The "Playing as" box where a player picks their name (remembered in the browser). */
function playingAsBar() {
  var ps = players();
  var kids = [];
  if (isModerator) {
    var sel = h("select", { id: "me-select", onchange: function (e) {
      adminPick = e.target.value || null; confirmKey = null;
      try { if (adminPick) localStorage.setItem("chess-ladder-me", adminPick); else localStorage.removeItem("chess-ladder-me"); } catch (x) {}
      syncMe(); render();
    } }, h("option", { value: "" }, "Choose a player"),
      ps.map(function (p, i) { return h("option", { value: p.id, selected: p.id === playingAsId }, "#" + (i + 1) + "  " + p.name); }));
    kids.push(h("label", { class: "field", for: "me-select" }, (viewAs === "player" ? "Previewing as (pick any player)" : "Playing as (moderators can choose anyone)"), sel));
  }
  if (lichessUser) {
    kids.push(h("div", { class: "row", style: "justify-content:space-between" },
      h("p", { class: "small", style: "margin:0", text: "Logged in with Lichess as " + lichessUser.username + "." }),
      h("button", { class: "ghost", onclick: lichessLogout }, "Log out")));
    if (indexOf(lichessUser.id) < 0) kids.push(h("p", { class: "small warn-text", text: lichessUser.username + " isn't on the ladder. If that's a different account from the one you play on, log out and log in with the right one." }));
  } else {
    kids.push(h("div", { class: "row", style: "justify-content:space-between" },
      h("p", { class: "small", style: "margin:0;flex:1 1 220px", text: isModerator ? "Moderators can also log in with Lichess." : "Log in with your Lichess account to issue challenges. Lichess confirms your username, and this page asks for no other permissions." }),
      h("button", { onclick: lichessLogin }, "Log in with Lichess")));
  }
  if (!canWrite) kids.push(h("p", { class: "small warn-text", text: "Connecting. If this doesn't clear, check your connection." }));
  return h("section", { class: "panel whobar", "aria-label": "Who you are" }, kids);
}

/* Runs once when the page opens: finishes any Lichess login, connects to the database, starts listening to the ladder and every collection,
   and works out from the signed-in account whether the viewer is a moderator. A failed moderator check shows a warning at the top of the page. */
async function startPage() {
  await finishLichessLogin();
  render();
  var cfg = CFG.firebase;
  if (!window.firebase || !cfg || !cfg.projectId || /YOUR_/.test(JSON.stringify(cfg))) { dbMissing = true; render(); return; }
  firebase.initializeApp(cfg);
  auth = firebase.auth(); db = firebase.firestore();
  downloads = downloadShim();
  var timer = setTimeout(function () { if (!dataLoaded.ladder) { loadingIsSlow = true; render(); } }, 10000);
  db.doc("ladder/current").onSnapshot(function (s) {
    ladder = s.exists ? readLadderRecord(s.data()) : null;
    if (!s.metadata.fromCache || s.exists) { dataLoaded.ladder = true; clearTimeout(timer); }
    render();
  }, function (e) { loadError = e; clearTimeout(timer); render(); });
  subscribeToCollection("challenges", function (rows) { challenges = rows; });
  watchByesAndRevocations();
  subscribeToCollection("pairings", function (rows) { pairingsDocs = rows; });
  subscribeToCollection("inactivity", function (rows) { inactivityDocs = rows; });
  subscribeToCollection("cards", function (rows) { cardDocs = rows; });
  subscribeToCollection("profiles", function (rows) { profileDocs = rows; });
  auth.onAuthStateChanged(async function (u) {
    viewingAsModerator = false; isOwner = false; isModerator = false; realOwner = false; moderatorRows = []; currentModeratorRows = []; olderModeratorRows = []; staleStored.admins = {};
    moderatorListUnsubs.forEach(function (stop) { stop(); }); moderatorListUnsubs = [];
    if (!u) {
      me = null; canWrite = false; render();
      auth.signInAnonymously().catch(function (e) {
        toast(e && e.code === "auth/operation-not-allowed" ? "Turn on Anonymous sign-in under Authentication in the Firebase console." : ((e && e.message) || "Couldn't connect."), true);
      });
      return;
    }
    me = u; canWrite = true;
    if (!u.isAnonymous && u.email) {
      try {
        var snap = await db.doc("moderators/" + u.email.toLowerCase()).get();
        if (!snap.exists) snap = await db.doc("admins/" + u.email.toLowerCase()).get();   /* the older collection, until Update Saved Data has moved it */
        if (snap.exists) { isModerator = true; realOwner = snap.data().role === "owner"; viewingAsModerator = viewAs !== "player"; isOwner = realOwner && viewingAsModerator; }
      } catch (e) { warningNotice = "Couldn't verify your moderator access, so you may be seeing the player view. Reload the page to try again."; }
    }
    if (isModerator) {
      var mergeModerators = function () {
        var have = {}; currentModeratorRows.forEach(function (r) { have[r.id] = 1; });
        moderatorRows = currentModeratorRows.concat(olderModeratorRows.filter(function (r) { return !have[r.id]; }));
        staleStored.admins = {};
        if (realOwner) olderModeratorRows.forEach(function (r) { var row = Object.assign({}, r); staleStored.admins[r.id] = { collection: "moderators", id: r.id, row: row }; });
        render();
      };
      moderatorListUnsubs.push(db.collection("moderators").onSnapshot(function (sn) { currentModeratorRows = sn.docs.map(function (x) { return Object.assign({ id: x.id }, x.data()); }); mergeModerators(); }, function () {}));
      moderatorListUnsubs.push(db.collection("admins").onSnapshot(function (sn) { olderModeratorRows = sn.docs.map(function (x) { return Object.assign({ id: x.id }, x.data()); }); mergeModerators(); }, function () {}));
    }
    render();
  });
}
