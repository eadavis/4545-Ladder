/* Colours (who plays White): when pairings are saved, either the challenger plays White (the old rule) or the colours are balanced by the FIDE
   Dutch-system rules (C.04.3, Articles 1.6, 1.7 and 5.2). Pairings themselves never depend on colour; colours are decided only when a set is saved.
   Settings on the ladder document: balancedColors (true/false) and colorBalanceFromRound (the first round whose games count, default 20). */

var colorFromDraft = null; /* "Count games from round" box in Moderator Tools */

/* True when saved pairings get balanced colours rather than "the challenger plays White". */
function balancedColorsOn() { return !!(ladder && ladder.balancedColors); }

/* The first round whose games count towards colour balance. */
function colorBalanceFromRound() { return ladder && ladder.colorBalanceFromRound != null ? ladder.colorBalanceFromRound : 20; }

/* A fair coin: true or false. Used only to break ties in colour allocation. */
function flipCoin() { return Math.random() < 0.5; }

/* The colours a player had in games that were really played, oldest first, as [{ round, colour }] with colour "W" or "B".
   Forfeits (any result with an F) and games without pairings are left out. Only rounds before beforeRound, and from fromRound on, are included. */
function playedColors(id, beforeRound, fromRound) {
  var out = [];
  pairingsDocs.slice().sort(function (a, b) { return a.round - b.round; }).forEach(function (doc) {
    if (doc.round >= beforeRound || doc.round < fromRound) return;
    (doc.pairs || []).forEach(function (g) {
      if (g.whiteId !== id && g.blackId !== id) return;
      if (readResult(g.result).forfeit) return;
      out.push({ round: doc.round, colour: g.whiteId === id ? "W" : "B" });
    });
  });
  return out;
}

/* A player's colour preference from their counted games (FIDE 1.6 and 1.7): { colour: "W" | "B" | null, strength, difference }.
   strength is 3 for absolute (difference beyond +1 or -1, or the same colour in the last two games), 2 for strong (difference of +1 or -1),
   1 for mild (difference 0, alternate from the last game) and 0 for none (no counted games). difference is White games minus Black games. */
function colorPreference(played) {
  if (!played.length) return { colour: null, strength: 0, difference: 0 };
  var diff = played.filter(function (x) { return x.colour === "W"; }).length - played.filter(function (x) { return x.colour === "B"; }).length;
  var n = played.length, last = played[n - 1].colour, sameTwice = n >= 2 && played[n - 2].colour === last;
  if (diff > 1) return { colour: "B", strength: 3, difference: diff };
  if (diff < -1) return { colour: "W", strength: 3, difference: diff };
  if (sameTwice) return { colour: last === "W" ? "B" : "W", strength: 3, difference: diff };
  if (diff === 1) return { colour: "B", strength: 2, difference: diff };
  if (diff === -1) return { colour: "W", strength: 2, difference: diff };
  return { colour: last === "W" ? "B" : "W", strength: 1, difference: diff };
}

/* Decides which of two players gets White in a game in round r. Returns the id of the player who plays White.
   a and b are { id, rank } (rank 1 is the highest). The rules, in order (FIDE 5.2): 1 grant both preferences; 2 grant the stronger preference (if both are absolute,
   the wider colour difference); 3 alternate from the most recent round in which one had White and the other Black (this looks at all earlier games, not only counted ones);
   4 grant the preference of the higher ranked player; 5 flip a coin. Only games from colorBalanceFromRound() on count for preferences. */
function whoPlaysWhite(a, b, r) {
  var from = colorBalanceFromRound();
  var pa = colorPreference(playedColors(a.id, r, from)), pb = colorPreference(playedColors(b.id, r, from));
  var whiteFor = function (colour, p) { return colour === "W" ? p.id : (p === a ? b.id : a.id); };
  var opposite = function (c) { return c === "W" ? "B" : "W"; };
  if (pa.colour && !pb.colour) return whiteFor(pa.colour, a);
  if (pb.colour && !pa.colour) return whiteFor(pb.colour, b);
  if (pa.colour && pb.colour) {
    if (pa.colour !== pb.colour) return whiteFor(pa.colour, a);
    if (pa.strength !== pb.strength) return pa.strength > pb.strength ? whiteFor(pa.colour, a) : whiteFor(pb.colour, b);
    if (pa.strength === 3 && Math.abs(pa.difference) !== Math.abs(pb.difference)) return Math.abs(pa.difference) > Math.abs(pb.difference) ? whiteFor(pa.colour, a) : whiteFor(pb.colour, b);
  }
  var ha = playedColors(a.id, r, 0), hb = playedColors(b.id, r, 0), byRound = {};
  hb.forEach(function (x) { byRound[x.round] = x.colour; });
  for (var i = ha.length - 1; i >= 0; i--) {
    var other = byRound[ha[i].round];
    if (other && other !== ha[i].colour) return ha[i].colour === "W" ? b.id : a.id;
  }
  var higher = a.rank < b.rank ? a : b, hp = higher === a ? pa : pb;
  if (hp.colour) return whiteFor(hp.colour, higher);
  return flipCoin() ? a.id : b.id;
}

/* The colour fields of a game for these two players: whiteId, blackId, their names and ranks, and colorRule ("balanced" or "challenger").
   The challenger plays White unless balanced colours are on. */
function colorFields(game, r) {
  var chId = gameChallengerId(game), tgId = gameTargetId(game);
  var chRank = gameChallengerRank(game), tgRank = gameTargetRank(game);
  var whiteIsChallenger = true, rule = "challenger";
  if (balancedColorsOn()) {
    rule = "balanced";
    whiteIsChallenger = whoPlaysWhite({ id: chId, rank: chRank }, { id: tgId, rank: tgRank }, r) === chId;
  }
  var w = whiteIsChallenger ? "challenger" : "target", b = whiteIsChallenger ? "target" : "challenger";
  var pick = function (side, what) { return side === "challenger" ? game["challenger" + what] : game["target" + what]; };
  return { whiteId: pick(w, "Id"), blackId: pick(b, "Id"), whiteName: pick(w, "Name"), blackName: pick(b, "Name"),
    whiteRank: pick(w, "Rank"), blackRank: pick(b, "Rank"), colorRule: rule };
}

/* Turns pairings without colours (from the pairing tool) into saved games with colours. A pair that was already saved for this round keeps its colours
   (previous is the saved games of the round, or none); only new pairs are allocated. */
function withColors(pairs, previous, r) {
  return pairs.map(function (g) {
    var old = (previous || []).find(function (x) { return pairingKey(x.whiteId, x.blackId) === pairingKey(gameChallengerId(g), gameTargetId(g)); });
    var c = old ? { whiteId: old.whiteId, blackId: old.blackId, whiteName: old.whiteName, blackName: old.blackName, whiteRank: old.whiteRank, blackRank: old.blackRank, colorRule: old.colorRule || "challenger" } : colorFields(g, r);
    return Object.assign({}, g, c);
  });
}

/* Swaps who plays White in one saved game of this round. Only allowed before a result is entered. The game is marked colorRule "swapped". */
function swapGameColors(i) {
  var saved = pairingsDocs.find(function (x) { return x.round === round(); });
  if (!saved) return;
  act(async function () {
    var pairs = (saved.pairs || []).map(function (p) { return Object.assign({}, p); });
    var p = pairs[i];
    if (!p) throw new Error("That game is no longer in the pairings.");
    if (readResult(p.result).kind) throw new Error("Colors can only be swapped before a result is entered.");
    pairs[i] = Object.assign({}, p, { whiteId: p.blackId, blackId: p.whiteId, whiteName: p.blackName, blackName: p.whiteName,
      whiteRank: p.blackRank, blackRank: p.whiteRank, colorRule: "swapped" });
    await db.doc("pairings/round-" + round()).update({ pairs: pairs });
  }, "Colors swapped.", true);
}

/* Saves the "Balance colors" switch. */
function saveBalancedColors(on) {
  act(function () { return db.doc("ladder/current").update({ balancedColors: !!on }); }, on ? "Colors will be balanced when pairings are saved." : "The challenger will play White when pairings are saved.");
}

/* Saves the first round whose games count for colour balance. */
function saveColorBalanceFromRound() {
  var n = Math.floor(Number(colorFromDraft));
  if (!isFinite(n) || n < 1) { toast("Enter a round number, 1 or more.", true); return; }
  act(function () { return db.doc("ladder/current").update({ colorBalanceFromRound: n }); }, "Color balance now counts games from round " + n + ".");
  colorFromDraft = null;
}

/* The Moderator Tools box for colours: the Balance Colors switch and the first counted round. */
function colorSettingsBlock() {
  var from = colorFromDraft == null ? colorBalanceFromRound() : colorFromDraft;
  return h("div", { style: "display:flex;flex-direction:column;gap:6px;width:100%" },
    h("label", { style: "display:flex;gap:8px;align-items:center;font-weight:600" },
      h("input", { type: "checkbox", id: "set-balance", checked: balancedColorsOn(), disabled: busy || !ladder, onchange: function (e) { saveBalancedColors(e.target.checked); } }),
      "Balance Colors"),
    h("div", { class: "small muted", text: balancedColorsOn()
      ? "When pairings are saved, White goes to whoever is owed it by the FIDE colour rules. Games before the round below don't count (except to break ties)."
      : "Off: when pairings are saved, the challenger plays White." }),
    h("label", { for: "set-balance-from", style: "font-weight:600", text: "Count games for color balance from round" }),
    h("div", { style: "display:flex;gap:8px;align-items:center" },
      h("input", { id: "set-balance-from", type: "number", min: "1", value: from, style: "width:6em;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:9px 10px", oninput: function (e) { colorFromDraft = e.target.value; } }),
      h("button", { class: "ghost", disabled: busy || !ladder, onclick: saveColorBalanceFromRound }, "Save")));
}
