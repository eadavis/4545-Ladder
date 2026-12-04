/* boot.js - Runs last on every page: reads the page address, then starts the page. */
"use strict";

if (PAGE !== "all") { try { viewAs = sessionStorage.getItem("chess-ladder-view") === "player" ? "player" : "mod"; } catch (e) {} } /* the Moderator/Player choice follows you between pages */
profileId = profileIdFromHash();
if (PAGE === "profile") currentTab = "me";
else if (PAGE === "moderator") currentTab = "org";
else if (roundFromHash() != null) { currentTab = "rounds"; openRoundSections.add(roundFromHash()); }
else if (tabFromHash()) currentTab = tabFromHash();
window.addEventListener("hashchange", function () {
  var rh = roundFromHash();
  if (rh != null) { profileId = null; profileDraft = null; currentTab = "rounds"; openRoundSections.add(rh); scrollRoundTo = rh; render(); setTimeout(scrollToRound, 60); return; }
  var th = tabFromHash();
  if (th) { profileId = null; profileDraft = null; currentTab = th; render(); return; }
  var id = profileIdFromHash(); if (id !== profileId) { profileId = id; profileDraft = null; render(); }
});
startPage();
