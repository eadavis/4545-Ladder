/* ladder.js - Issue Challenges: the player panel (challenges, byes, immunity) and the ladder list. */
"use strict";

/* Returns null when `me` may challenge `target`, otherwise the reason in plain words. */
function whyCannotChallenge(meP, target, d) {
  var mi = indexOf(meP.id), ti = indexOf(target.id);
  if (d.byeRequests.has(meP.id)) return "You requested a bye this round.";
  if (ti >= mi || (mi - ti > challengeReach() && !isNewPlayer(meP.id))) return "Out of reach.";
  if (playedLastRoundTogether(meP.id, target.id)) return "You cannot repeat a pairing until one of you plays a different opponent.";
  var dupe = d.challenges.some(function (c) { return c.challengerId === meP.id && c.targetId === target.id; });
  if (dupe) return "Already challenged";
  return null;
}

/* One player's challenges in the order they ranked them (1st choice first). */
function choicesOf(challengerId, d) {
  return d.challenges.filter(function (c) { return c.challengerId === challengerId; })
    .sort(function (a, b) { return (a.preference != null ? a.preference : 1e9) - (b.preference != null ? b.preference : 1e9) || (a.at || 0) - (b.at || 0); });
}

/* Removes every challenge the playing-as player has sent this round. */
function clearMyChallenges() {
  act(async function () {
    requireChallengesOpen();
    var mine = choicesOf(playingAsId, challengeState());
    for (var i = 0; i < mine.length; i++) await db.doc("challenges/" + mine[i].id).delete();
  }, "All your challenges are cleared.");
}

/* place = 0 removes the challenge to targetId; place >= 1 puts that player at that place in the playing-as player's ordered choices.
   This takes several database writes in a row (add or delete, then renumber the others). If one fails partway, the choices may be
   partly saved, so the error says to check the order. The cutoff is checked here in the page only; the database rules do not enforce it. */
function setChoice(targetId, place) {
  act(async function () {
    requireChallengesOpen();
    var d = challengeState();
    var meP = players()[indexOf(playingAsId)], t = players()[indexOf(targetId)];
    if (!meP || !t) throw new Error("That player is no longer on the ladder.");
    var mine = choicesOf(playingAsId, d);
    var cur = mine.find(function (c) { return c.targetId === targetId; });
    if (!cur && place > 0) { var why = whyCannotChallenge(meP, t, d); if (why) throw new Error(t.name + " can't be challenged right now. " + why); }
    var order = mine.filter(function (c) { return c.targetId !== targetId; });
    try {
      if (cur && place === 0) await db.doc("challenges/" + cur.id).delete();
      if (place > 0) order.splice(Math.min(place - 1, order.length), 0, cur || { fresh: true, targetId: targetId });
      for (var i = 0; i < order.length; i++) {
        var item = order[i], want = i + 1;
        if (item.fresh) {
          await db.collection("challenges").add(Object.assign({
            challengerId: meP.id, challengerName: meP.name, challengerRank: indexOf(meP.id) + 1,
            targetId: t.id, targetName: t.name, targetRank: indexOf(t.id) + 1,
            round: round(), preference: want, at: Date.now()
          }, PLATFORM.writerFields()));
        } else if (item.preference !== want) {
          await db.doc("challenges/" + item.id).update({ preference: want });
        }
      }
    } catch (e) {
      throw new Error("Your choices may be only partly saved. Check the order below and try again. (" + errText(e) + ")");
    }
  }, place === 0 ? "Challenge removed." : "Saved as your " + ordinal(place) + " choice.");
}

/* Everyone the player could challenge right now, ignoring any challenges they have already sent, from the top of the ladder down (#1 first). */
function availableTargets(meP, d) {
  var open = { byeRequests: d.byeRequests, challenges: d.challenges.filter(function (c) { return c.challengerId !== meP.id; }) };
  return players().filter(function (t) { return !whyCannotChallenge(meP, t, open); });
}

/* Replaces the playing-as player's choices with every player they can challenge: topDown puts the highest ranked first,
   otherwise the closest above them first. Challenges that already exist are kept (and renumbered) rather than re-added. */
function challengeAllAvailable(topDown) {
  act(async function () {
    requireChallengesOpen();
    var d = challengeState(), meP = players()[indexOf(playingAsId)];
    if (!meP) throw new Error("You are no longer on the ladder.");
    var targets = availableTargets(meP, d); if (!topDown) targets.reverse();
    if (!targets.length) throw new Error("There is no one you can challenge right now.");
    var mine = choicesOf(playingAsId, d), keep = {};
    try {
      for (var i = 0; i < mine.length; i++) {
        var want = targets.findIndex(function (t) { return t.id === mine[i].targetId; });
        if (want < 0) await db.doc("challenges/" + mine[i].id).delete(); else keep[mine[i].targetId] = mine[i];
      }
      for (var j = 0; j < targets.length; j++) {
        var t = targets[j], old = keep[t.id];
        if (!old) {
          await db.collection("challenges").add(Object.assign({
            challengerId: meP.id, challengerName: meP.name, challengerRank: indexOf(meP.id) + 1,
            targetId: t.id, targetName: t.name, targetRank: indexOf(t.id) + 1,
            round: round(), preference: j + 1, at: Date.now()
          }, PLATFORM.writerFields()));
        } else if (old.preference !== j + 1) await db.doc("challenges/" + old.id).update({ preference: j + 1 });
      }
    } catch (e) {
      throw new Error("Your choices may be only partly saved. Check the order below and try again. (" + errText(e) + ")");
    }
  }, "Challenged everyone available, " + (topDown ? "top down." : "bottom up."));
}

/* The "Challenge everyone" box on the player's card: two buttons, each opening a confirmation first. Null when they asked for a bye. */
function challengeAllAction(me, d) {
  if (d.byeRequests.has(me.id)) return null;
  var n = availableTargets(me, d).length;
  var key = confirmKey === "challengeall-top" ? true : confirmKey === "challengeall-bottom" ? false : null;
  if (key !== null) {
    return confirmBox("Challenge all " + plural(n, "available player") + ", " + (key ? "starting from the highest ranked" : "starting from the lowest ranked") + "? This replaces your current choices.",
      "Challenge them all", function () { challengeAllAvailable(key); });
  }
  var off = busy || !canChangeChallenges() || !n;
  return h("div", { class: "action-row" }, h("div", { class: "action-text" }, h("b", { text: "Challenge everyone available" }),
      h("span", { class: "muted small", text: "Challenge every player you can, starting from either the highest or lowest ranked of available players. This replaces your current choices." })),
    h("div", { class: "row" },
      h("button", { disabled: off, onclick: function () { ask("challengeall-top"); } }, "Highest down"),
      h("button", { disabled: off, onclick: function () { ask("challengeall-bottom"); } }, "Lowest up")));
}

/* Players can't change challenges after the cutoff. Moderators still can. */
function challengesLocked() { var c = challengeCutoffTime(); return !!c && Date.now() >= c && !viewingAsModerator; }

/* True when this viewer may add or change challenges right now. */
function canChangeChallenges() { return canWrite && !challengesLocked(); }

/* Stops an action with a plain-words error when challenges are locked for this viewer. */
function requireChallengesOpen() { if (challengesLocked()) throw new Error("Challenges closed at " + formatUtcTime(challengeCutoffTime()) + ". Ask a moderator to change them."); }

/* The line saying when challenges close (or closed), shown on Issue Challenges. */
function challengeCutoffNotice() {
  var c = challengeCutoffTime();
  if (!c) return null;
  var closed = Date.now() >= c;
  return h("p", { class: "small " + (closed ? "warn-text" : "muted") }, closed
    ? ["Challenges closed at ", withLocalTimeTip(c, formatUtcTime(c)), "." + (viewingAsModerator ? " You can still change them as a moderator." : " Only moderators can change them now.")]
    : ["Challenges close at ", withLocalTimeTip(c, formatUtcTime(c)), "."]);
}

/* The playing-as player asks to sit out this round. The moderator sees the request and no more challenges can be sent. */
function requestBye() {
  act(async function () {
    requireChallengesOpen();
    if (challengeState().byeRequests.has(playingAsId)) throw new Error("You already requested a bye this round.");
    await db.collection("byesAndRevocations").add(Object.assign({ type: "bye", playerId: playingAsId, round: round(), at: Date.now() }, PLATFORM.writerFields()));
  }, "Bye requested. The moderator can see it.");
}

/* Withdraws the playing-as player's bye request for this round. */
function cancelByeRequest() {
  act(async function () {
    requireChallengesOpen();
    var id = challengeState().byeRequests.get(playingAsId);
    if (id) await db.doc("byesAndRevocations/" + id).delete();
  }, "Bye request cancelled.");
}

/* Undoes revokeImmunity for the playing-as player by deleting their "revoke" entries. */
function restoreImmunity() {
  act(async function () {
    requireChallengesOpen();
    var mine = byesAndRevocations.filter(function (m) { return m.type === "revoke" && m.playerId === playingAsId; });
    for (var i = 0; i < mine.length; i++) await db.doc("byesAndRevocations/" + mine[i].id).delete();
  }, "Immunity restored.");
}

/* The playing-as player gives up their immunity this round (saved as a "revoke" entry). */
function revokeImmunity() {
  act(function () { requireChallengesOpen(); return db.collection("byesAndRevocations").add(Object.assign({ type: "revoke", playerId: playingAsId, at: Date.now() }, PLATFORM.writerFields())); }, "Immunity waived.");
}

/* Warning for the selected or logged-in player when they are inactive: strikes so far and when removal would come. */
function myInactivityWarning(d) {
  var mi = indexOf(playingAsId); if (mi < 0) return null;
  var me = players()[mi], S = standingStreak(me.id), R = round();
  if (S < 3) return null;
  var challenged = currentChallengers(d).has(me.id), lines = [];
  var strikes = Math.min(2, S - 3);
  if (challenged) {
    lines.push(h("p", { style: "margin:0;font-weight:600", text: "You are inactive (" + S + " rounds in a row without a challenge or a game), but you have a challenge this round, so you won't get another strike or be removed." }));
  } else {
    lines.push(h("p", { style: "margin:0;font-weight:600", text: "You are inactive: " + S + " rounds in a row without a challenge or a game. Make a challenge this round to avoid losing ranking." }));
  }
  for (var k = 1; k <= strikes; k++) lines.push(h("p", { style: "margin:0", text: "Strike " + k + " of 2: you moved down one spot." }));
  if (!challenged) {
    var removeRound = R + 5 - S;
    if (S < 5) lines.push(h("p", { style: "margin:0", text: "If you don't make a challenge this round, you'll get strike " + (S - 2) + " (down one spot) when round " + R + " ends." }));
    lines.push(h("p", { style: "margin:0;font-weight:600", text: removeRound <= R ? "If you don't make a challenge this round, you'll be removed from the ladder when round " + R + " ends." : "If you stay inactive, you'll be removed from the ladder when round " + removeRound + " ends." }));
  }
  return h("section", { class: "panel", style: "border:1px solid var(--warn);display:flex;flex-direction:column;gap:6px", "aria-label": "Inactivity warning" }, lines);
}

/* The box above the ladder with the playing-as player's own card, or a note if they can't save. Null if there is nothing to show. */
function myPanel(d) {
  var ps = players();
  var myIndex = indexOf(playingAsId), me = myIndex >= 0 ? ps[myIndex] : null;
  var kids = [];
  if (!canWrite && PLATFORM.text.cannotWriteNote) kids.push(h("p", { class: "small warn-text", text: PLATFORM.text.cannotWriteNote }));
  if (me) kids.push(myCard(me, myIndex, d));
  return kids.length ? h("section", { class: "panel", "aria-label": "Your ladder spot" }, kids) : null;
}

/* The bye box on the player's card: "Request a bye", or (when one is already requested) "Cancel request". Each opens a confirmation first. */
function byeAction(onBye) {
  if (onBye) {
    return confirmKey === "cancelbye"
      ? confirmBox("Cancel your bye request for this round?", "Cancel request", cancelByeRequest)
      : h("div", { class: "action-row" }, h("div", { class: "action-text" }, h("b", { text: "Bye requested for round " + round() }), h("span", { class: "muted small", text: "The moderator can see your request. You can't send challenges while it stands." })),
          h("button", { class: "ghost", disabled: busy || !canChangeChallenges(), onclick: function () { ask("cancelbye"); } }, "Cancel request"));
  }
  return confirmKey === "bye"
    ? confirmBox("Request a bye for round " + round() + "? You won't be able to send challenges this round.", "Request bye", requestBye)
    : h("div", { class: "action-row" }, h("div", { class: "action-text" }, h("b", { text: "Request a bye" }), h("span", { class: "muted small", text: "Sit out this round. The moderator sees who has asked." })),
        h("button", { disabled: busy || !canChangeChallenges(), onclick: function () { ask("bye"); } }, "Request a bye"));
}

/* The immunity box on the player's card: "Waive your immunity" when immune, "Restore your immunity" after waiving, otherwise nothing (null). */
function immunityAction(immune, immunityRevoked) {
  if (immune) {
    return h("div", { class: "action-row" }, h("div", { class: "action-text" }, h("b", { text: "Waive your immunity" }), h("span", { class: "muted small", text: "Gives up your immune status. You can restore it later." })),
      h("button", { class: "danger", disabled: busy || !canChangeChallenges(), onclick: revokeImmunity }, "Waive immunity"));
  }
  if (immunityRevoked) {
    return h("div", { class: "action-row" }, h("div", { class: "action-text" }, h("b", { text: "Restore your immunity" }), h("span", { class: "muted small", text: "Becomes immune again when pairings are run." })),
      h("button", { disabled: busy || !canChangeChallenges(), onclick: restoreImmunity }, "Restore immunity"));
  }
  return null;
}

/* The "Your choices: 1. ... 2. ..." line with the Clear all challenges button. Null when the player has no challenges. */
function myChoicesLine(me, d) {
  var list = choicesOf(me.id, d);
  if (!list.length) return null;
  return h("div", { class: "row", style: "justify-content:space-between" },
    h("p", { class: "small", style: "margin:0;flex:1 1 200px", text: "Your choices: " + list.map(function (c, i) { return (i + 1) + ". " + c.targetName + (playedLastRoundTogether(me.id, c.targetId) ? " (can't repeat)" : ""); }).join("   ") }),
    h("button", { class: "ghost", disabled: busy || !canChangeChallenges(), onclick: clearMyChallenges }, "Clear all challenges"));
}

/* The playing-as player's card: rank, name, chips, their ranked choices, and the bye and immunity boxes.
   myIndex is their 0-based place on the ladder. */
function myCard(me, myIndex, d) {
  var immune = isImmune(me, d), onBye = d.byeRequests.has(me.id);
  var immunityRevoked = hasImmunity(me) && d.immunityRevoked.has(me.id);
  var chips = [];
  if (immune) chips.push(chip("Immune", "immune"));
  if (immunityRevoked) chips.push(chip("Immunity waived", ""));
  if (onBye) chips.push(chip("Bye requested", "bye"));

  var playerByeOptions = byeAction(onBye);
  var playerActionOptions = [playerByeOptions];
  var immunityOptions = immunityAction(immune, immunityRevoked);
  if (immunityOptions) playerActionOptions.push(immunityOptions);
  var challengeAllOptions = challengeAllAction(me, d);
  if (challengeAllOptions) playerActionOptions.push(challengeAllOptions);
  if (challengesLocked()) playerActionOptions.push(h("p", { class: "small muted" }, "Challenges, bye requests and immunity changes closed at ", withLocalTimeTip(challengeCutoffTime(), formatUtcTime(challengeCutoffTime())), ". Ask a moderator if something needs to change."));
  return h("div", { class: "panel", style: "padding:0;border:none;background:transparent;gap:14px" },
    h("div", { class: "me-head" },
      h("div", { class: "big-rank num", text: "#" + (myIndex + 1) }),
      h("div", { style: "min-width:0" }, h("div", { class: "me-name", text: me.name }), chips.length ? h("div", { class: "chips" }, chips) : null)),
    myChoicesLine(me, d),
    h("div", { class: "action-list" }, playerActionOptions));
}

/* The little marker beside a rank on the ladder: "New" for a player who wasn't on last round's ladder, otherwise one arrow and the number of
   places they moved since the start of last round (a dash for no change). The arrow is solid when their own game moved them and hollow when
   other games pushed them. Null before any round has been recorded. */
function rankChangeChip(p, i) {
  var lastRoundRanks = previousRoundRanks();
  if (!lastRoundRanks) return null;
  if (lastRoundRanks[p.id] == null) return h("span", { class: "delta new", text: "New" });
  var spotsMoved = lastRoundRanks[p.id] - (i + 1), n = Math.abs(spotsMoved);
  if (spotsMoved === 0) return h("span", { class: "delta same" }, arrowMark("none", 1, false, "No change since last round", true));
  var own = movedByOwnGame(pairingsDocs.find(function (x) { return x.round === round() - 1; }), p.id);
  return h("span", { class: "delta " + (spotsMoved > 0 ? "up" : "down") },
    arrowMark(spotsMoved > 0 ? "up" : "down", 1, own, (spotsMoved > 0 ? "Up " : "Down ") + n + " since last round" + (own ? "" : ", pushed by other games"), true), String(n));
}

/* What goes in the right-hand cell of a ladder row for a player the playing-as player can reach: the choice menu
   ("No challenge", "1st choice", ...), or the reason a challenge isn't allowed (plus Remove if one is already sent). */
function challengeControl(me, myIndex, p, d) {
  var challengeOptions = [];
  var myChoiceIndex = choicesOf(me.id, d).findIndex(function (c) { return c.targetId === p.id; });
  var why = (myChoiceIndex >= 0 && !playedLastRoundTogether(me.id, p.id)) ? null : whyCannotChallenge(me, p, d);
  if (why) {
    challengeOptions.push(h("span", { class: "ladder-reason", text: why }));
    if (myChoiceIndex >= 0) challengeOptions.push(h("button", { class: "link", disabled: busy || !canChangeChallenges(), onclick: function () { setChoice(p.id, 0); } }, "Remove"));
  } else {
    var choiceCount = isNewPlayer(me.id) ? myIndex : Math.min(challengeReach(), myIndex);
    var opts = [h("option", { value: "0", selected: myChoiceIndex < 0 }, "No challenge")];
    for (var k = 1; k <= choiceCount; k++) opts.push(h("option", { value: String(k), selected: myChoiceIndex + 1 === k }, ordinal(k) + " choice"));
    challengeOptions.push(h("select", { class: "compact-select", id: "pref-" + p.id, "aria-label": "Your choice for " + p.name, disabled: busy || !canChangeChallenges(),
      onchange: function (e) { setChoice(p.id, Number(e.target.value)); } }, opts));
  }
  return challengeOptions;
}

/* One row of the ladder: rank and rank change, name and chips, and (when in reach) the challenge control.
   me is the playing-as player (or null) and myIndex their 0-based place. */
/* The "Challenged:" line under a player on the Issue Challenges ladder: everyone they have challenged this round, in the order they ranked them, or null when they have not challenged anyone.
   Anyone can see it. The whole line is in the muted text colour, and the playing-as player's own name is ringed. */
function challengedLine(p, d) {
  var names = choicesOf(p.id, d).map(function (c) {
    var t = players().find(function (z) { return z.id === c.targetId; });
    return t ? t : null;
  }).filter(Boolean);
  if (!names.length) return null;
  var kids = ["Challenged: "];
  names.forEach(function (t, k) {
    if (k) kids.push(", ");
    var link = profileLink(t.id, t.name);
    if (t.id === playingAsId) link.classList.add("challenged-you");
    kids.push(h("span", { class: "num", text: (k + 1) + ". " }), link);
  });
  return h("div", { class: "ladder-challenged small muted" }, kids);
}

function ladderRow(p, i, me, myIndex, d) {
  var inMyReach = !!me && i < myIndex && (myIndex - i <= challengeReach() || isNewPlayer(me.id));
  var isPlayingAs = !!me && p.id === me.id;
  var chips = [];
  if (isPlayingAs) chips.push(chip("You", "you"));
  if (isImmune(p, d)) chips.push(chip("Immune", "immune"));
  else if (hasImmunity(p) && d.immunityRevoked.has(p.id)) chips.push(chip("Immunity waived", ""));
  var inactiveRounds = standingStreak(p.id);
  if (inactiveRounds >= 3) chips.push(chip(inactiveLabel(inactiveRounds), "inactive"));
  if (d.byeRequests.has(p.id)) chips.push(chip("Bye requested", "bye"));
  var challengeOptions = inMyReach ? challengeControl(me, myIndex, p, d) : [];
  return h("li", { class: (inMyReach ? "reach " : "") + (isPlayingAs ? "me" : "") },
    h("div", { class: "ladder-rank num" }, "#" + (i + 1), rankChangeChip(p, i)),
    h("div", { class: "ladder-name" }, profileLink(p.id, p.name + PLATFORM.ratingTag(p)), chips.length ? h("div", { class: "chips" }, chips) : null, challengedLine(p, d)),
    h("div", { class: "ladder-buttons" }, challengeOptions));
}

/* The rules paragraph shown above the ladder. Edit the wording here. */
function ladderRulesText() {
  return "Challenge anyone up to " + challengeReach() + " spots above you, immune or not. New players can challenge anyone above them. A player who was challenged last round and has someone above they can legally challenge is immune. Immunity is checked when pairings are run, so immune players are eligible to be challenged (in case they decide to waive their immunity). Request a bye if you need to sit out a round.";
}

/* Why the playing-as player has nobody they can challenge right now, in plain words, or null when at least one challenge is open to them. */
function noChallengesMessage(me, myIndex, d) {
  if (myIndex === 0) return "You are at the top of the ladder, so there is nobody to challenge.";
  if (d.byeRequests.has(me.id)) return "You requested a bye this round, so you can't challenge anyone.";
  var ps = players();
  var open = ps.some(function (p, i) {
    if (i >= myIndex || !(myIndex - i <= challengeReach() || isNewPlayer(me.id))) return false;
    var chosen = choicesOf(me.id, d).some(function (c) { return c.targetId === p.id; });
    return (chosen && !playedLastRoundTogether(me.id, p.id)) || !whyCannotChallenge(me, p, d);
  });
  return open ? null : "You have no valid challenges this round.";
}

/* The Issue Challenges list: the rules, cutoff notice and help text, then a block headed "The Ladder" holding every player's row
   (and, just under the header, a note when the playing-as player has no valid challenges). */
function ladderList(d) {
  var ps = players(), myIndex = indexOf(playingAsId), me = myIndex >= 0 ? ps[myIndex] : null;
  var items = ps.map(function (p, i) { return ladderRow(p, i, me, myIndex, d); });
  var none = me ? noChallengesMessage(me, myIndex, d) : null;
  return h("section", { "aria-label": "Ladder", style: "display:flex;flex-direction:column;gap:10px" },
    h("p", { class: "rules", text: ladderRulesText() }),
    challengeCutoffNotice(),
    me ? h("p", { class: "small muted", text: "Shaded rows are players you can challenge. Rank your choices: 1st choice is who you most want to play. Pairing tries your 1st choice first, then works down." }) : null,
    h("div", { class: "panel", style: "gap:10px" },
      h("h2", {}, "The Ladder", h("span", { class: "muted small num", text: ps.length + " players" })),
      none ? h("p", { class: "small", text: none }) : null,
      previousRoundRanks() ? arrowKey(false) : null,
      h("ol", { class: "ladder", style: "list-style:none" }, items)));
}

TAB_VIEWS.ladder = function (d) {
  var kids = [];
  var mp = myPanel(d);
  if (mp) kids.push(mp);
  var iw = myInactivityWarning(d); if (iw) kids.push(iw);
  if (!mp && indexOf(playingAsId) < 0) kids.push(h("p", { class: "small muted", text: PLATFORM.text.choosePlayerPrompt }));
  kids.push(ladderList(d));
  return kids;
};
