# Chess Ladder

A static site (plain HTML, no build step) for running a chess ladder. Players rank the
people they want to challenge, request byes and revoke immunity. Moderators can import a starting
ladder and past rounds from an uploaded Excel file, run pairings, record results and start the next round.

It runs on GitHub Pages. Shared data (challenges, byes, pairings, results) lives in Firebase
Firestore. No Google API key is needed.

## 1. Firebase (free Spark plan is enough)

1. Go to https://console.firebase.google.com and create a project.
2. Build > Firestore Database > Create database (production mode).
3. Build > Authentication > Get started > Sign-in method > enable **Google** (for moderators) and
   **Anonymous** (for players, who never see a login screen).
4. Project settings > General > Your apps > add a **Web app**. Copy the config values
   (`apiKey`, `authDomain`, `projectId`, `appId`) into `config.js`.
5. Firestore > Rules: paste the contents of `firestore.rules` and publish.
6. Authentication > Settings > Authorized domains: add `YOUR-USERNAME.github.io`.

## 2. Make yourself the owner

Moderator tools only appear for emails listed in the `admins` collection, and the rules enforce
this on the server. Create the first one by hand:

1. Firestore > Start collection > Collection ID `admins`.
2. Document ID: your Google email in lower case, for example `you@gmail.com`.
3. Add a field `role` (string) with the value `owner`.

After that, open the site, sign in with that Google account, and add other moderators under
**Moderator tools > Moderators**. Only owners can add or remove moderators.

## 3. Starting workbook (optional)

No Google account access or API key is needed. To bring in your existing ladder, download your
spreadsheet from Google Sheets (File > Download > Microsoft Excel) and, on the site, choose the
file under Moderator tools > Starting Workbook. Then use the import buttons there.

Sheet layout the page expects:
- Ladder tab: columns `Ranking`, `Username`, and optionally `Immunity` (Y marks immune).
- Round tabs named `Round 1`, `Round 2`, and so on: games in columns B to G
  (white, vs, black, result, link), and the ladder at the start of the round in columns J to L.

## 4. Publish on GitHub

1. Create a repository and upload every file in this folder except `README.md` and `firestore.rules` (those two are optional): the three pages `index.html`, `profile.html` and `moderator.html`, `style.css`, `config.js`, and the script files `shared.js`, `platform-site.js`, `ladder.js`, `pairings.js`, `stats.js`, `rounds.js`, `profiles.js`, `moderator.js` and `boot.js`.
   - `index.html` is the main page (challenges, pairings, stats, past rounds).
   - `profile.html#username` is a player's profile (for example `profile.html#avery`); the link works for any Lichess username.
   - `moderator.html` holds the Moderator Tools, so players never download them.
2. Settings > Pages > Deploy from a branch > `main` / root.
3. Open `https://YOUR-USERNAME.github.io/REPO/`.

## Who can do what

| Person | Can do |
| --- | --- |
| Any visitor, no login | View the ladder, rank challenges, request a bye, revoke or restore their own immunity |
| Moderator (Google sign-in, listed in `admins`) | Everything above, plus import the ladder, run pairings, record results and links, start rounds |
| Owner | Moderator powers, plus add and remove moderators |

Players are signed in anonymously by the page, so they just open the link. Moderators use the
small "Moderator sign-in" link at the top.

Keep these in mind:
- Hiding the moderator section in the page is cosmetic. The real protection is `firestore.rules`,
  which Firebase checks on every read and write. Keep those rules published.
- The Firebase config in `config.js` is meant to be public.
- With no login, nothing verifies who a player is. Anyone can pick another player's name and change
  that player's choices, byes or immunity. The rules only check the shape of the data. Moderators
  can see everything and "Start next round" clears all challenges and byes. If this becomes a
  problem, add moderator-approved name claims, or require sign-in again.
- Anonymous sign-in is tied to a browser. If a player clears site data or switches device, they pick
  their name again and can still edit their entries.
- Anyone can read challenges, byes and pairings, because the ladder shows them.

## Updating an existing site

Replace all the page, script and style files listed in section 4 (the site is now split into three pages that share script files, so upload them all) and republish `firestore.rules` (Firestore > Rules). The rules now let everyone read `cards` (moderators still write them) and add a `profiles` collection (player availability and time control). `config.js` is unchanged, so keep your own.

### Moving to the renamed saved data (once)

This version saves some fields and two collections under clearer names: the bye and immunity requests collection `moves` is now `byesAndRevocations`, the moderators list `admins` is now `moderators`, and fields such as a game's `board` and `kind` are now `pairingNumber` and `source`. Data saved before keeps working. To convert it:

1. Republish `firestore.rules` first (Firestore > Rules). The new rules accept both the old and new names, and an email in either `admins` or `moderators` still counts as a moderator, so nobody is locked out.
2. Upload the new site files.
3. Sign in as an owner on `moderator.html`, open Export/Restore, and press **Update Saved Data**. A backup file is offered for download first. The button saves every old-format item under the new names, moves the old bye entries into `byesAndRevocations` and the moderators into `moderators`, and then disappears. It is safe to press again.
4. Later, once it has been done, the old-name support and the `admins` and `moves` blocks in the rules can be deleted.

## Lichess login and ratings

Players log in with Lichess (OAuth, no secret and no app registration needed) so the page knows which ladder player they are. The page asks for no permissions, only learns the username, and throws the token away. Moderators keep a dropdown to act as any player. Ratings shown next to names are Classical ratings from the public Lichess API, cached in the browser for six hours. A `?` means provisional or none.

Ladder names must match Lichess usernames. The page remembers the login in the browser, so players log in once per device. This identifies players in the page, but the Firestore rules are still trust-based: someone who bypasses the page could still write entries. Locking writes to verified players would need a small server (for example a Cloud Function) that checks the Lichess login and issues Firebase sign-in tokens.

Usernames are checked against Lichess whenever a moderator adds a player, loads a ladder from a pasted list or file, or imports it from the workbook. If any name isn't a valid, open Lichess account, nothing is imported and the message lists which names failed. Names are saved with Lichess's own capitalisation.
