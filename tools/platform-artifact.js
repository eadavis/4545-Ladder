/* platform-artifact.js - What is different in the Claude artifact: it connects through claude.use, and the viewer's permission
   (user.canEdit) decides who is a moderator. Everything else is shared code; shared code reaches this file only through PLATFORM. */
"use strict";

try { playingAsId = localStorage.getItem("chess-ladder-me"); } catch (e) {}

var PLATFORM = {
  name: "artifact",
  /* Turns a database error code into plain words, or null to use the error's own message. */
  errorText: function (code) {
    if (code === "invalid_argument") return "That was not allowed. Ask the moderator to share this page with you as a Contributor.";
    if (code === "quota_exceeded") return "The page has reached its storage limit. Tell the moderator.";
    if (code === "resource_exhausted" || code === "unavailable") return "Too busy right now. Try again in a moment.";
    if (code === "revoked") return "Your access to this page was removed.";
    return null;
  },
  /* Extra fields saved with every challenge and move (the GitHub site stamps the signed-in user's id; the artifact needs none). */
  writerFields: function () { return {}; },
  /* Called after the Moderator/Player toggle changes, and at the start of every redraw. */
  afterViewChange: function () {},
  beforeRender: function () {},
  /* The "Playing as" box (everyone picks their own name here) and an optional account bar above it. */
  playingAsBar: function () {
    var ps = players();
    var sel = h("select", { id: "me-select", onchange: function (e) {
      playingAsId = e.target.value || null; confirmKey = null;
      try { if (playingAsId) localStorage.setItem("chess-ladder-me", playingAsId); else localStorage.removeItem("chess-ladder-me"); } catch (x) {}
      render();
    } }, h("option", { value: "" }, "Choose your name"),
      ps.map(function (p, i) { return h("option", { value: p.id, selected: p.id === playingAsId }, "#" + (i + 1) + "  " + p.name); }));
    return h("section", { class: "panel whobar", "aria-label": "Who you are" }, h("label", { class: "field", for: "me-select" }, "Playing as", sel));
  },
  accountBar: function () { return null; },
  /* A player's Classical rating to show beside their name (the GitHub site looks these up on Lichess). */
  ratingTag: function (p) { return ""; },
  /* Checking usernames: the artifact takes names as typed. */
  officialName: async function (username) { return username; },
  withOfficialNames: async function (list) { return list; },
  /* Moderator Tools sections only this platform has, as [key, title, element]. */
  extraModeratorSections: function () { return []; },
  text: {
    dbMissingTitle: "Open the shared link",
    dbMissingBody: "The ladder is stored with this page. Open the page from its Claude link while signed in to see it and send challenges.",
    loadErrorBody: "You may have lost access to this page. Ask the moderator to share it with you again.",
    cannotWriteNote: "You can view the ladder. To send challenges, ask the moderator to share this page with you as a Contributor.",
    moderatorOnlyNote: "Only people with Editor access to this page see this section.",
    choosePlayerPrompt: "Choose your name above the tabs to see who you can challenge."
  }
};

/* Runs once when the page opens: connects to the platform, checks who is viewing (moderator? allowed to save?),
   then starts listening to the ladder and every collection. A failed permission check shows a warning at the top of the page. */
async function startPage() {
  render();
  var c = window.claude;
  if (!c || !c.use) { dbMissing = true; render(); return; }
  var got = await Promise.all([c.use("db"), c.use("user"), c.use("downloads")]);
  db = got[0]; user = got[1]; downloads = got[2];
  if (!db) { dbMissing = true; render(); return; }
  try { isModerator = user ? await user.canEdit() : false; }
  catch (e) { isModerator = false; warningNotice = "Couldn't verify your moderator access, so you may be seeing the player view. Reload the page to try again."; }
  viewingAsModerator = isModerator && viewAs !== "player";
  try { var cw = user ? await user.can("data.write") : null; canWrite = cw !== false; }
  catch (e) { canWrite = true; warningNotice = warningNotice || "Couldn't check whether you can save changes. If a save is refused, ask the moderator to check your access to this page."; }
  var timer = setTimeout(function () { if (!dataLoaded.ladder) { loadingIsSlow = true; render(); } }, 10000);
  db.doc("ladder/current").onSnapshot(function (s) {
    ladder = s.exists ? s.data() : null;
    if (!s.metadata.fromCache || s.exists) { dataLoaded.ladder = true; clearTimeout(timer); }
    render();
  }, function (e) { loadError = e; clearTimeout(timer); render(); });
  subscribeToCollection("challenges", function (rows) { challenges = rows; });
  subscribeToCollection("byesAndRevocations", function (rows) { byesAndRevocations = rows; });
  subscribeToCollection("pairings", function (rows) { pairingsDocs = rows; });
  subscribeToCollection("inactivity", function (rows) { inactivityDocs = rows; });
  subscribeToCollection("cards", function (rows) { cardDocs = rows; });
  subscribeToCollection("profiles", function (rows) { profileDocs = rows; });
}
