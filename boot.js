/* boot.js - Runs last on every page: reads the page address, then starts the page. */
"use strict";

if (PAGE !== "all") { try { viewAs = sessionStorage.getItem("chess-ladder-view") === "player" ? "player" : "mod"; } catch (e) {} } /* the Moderator/Player choice follows you between pages */
profileId = profileIdFromHash();
if (PAGE === "profile") currentTab = "me";
else if (PAGE === "moderator") { currentTab = "org"; applyTabTarget(); }
else if (roundFromHash() != null) { currentTab = "rounds"; pastRoundPick = roundFromHash(); }
else applyTabTarget();
window.addEventListener("hashchange", function () {
  var rh = roundFromHash();
  if (rh != null) { profileId = null; profileDraft = null; currentTab = "rounds"; pastRoundPick = rh; render(); return; }
  if (applyTabTarget()) { profileId = null; profileDraft = null; render(); return; }
  var id = profileIdFromHash(); if (id !== profileId) { profileId = id; profileDraft = null; render(); }
});
startPage();
