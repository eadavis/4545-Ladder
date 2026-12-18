import os
import html,re,json,glob,os
from guidelib import parse
bm=json.load(open('buildmap.json'))
MISSING={
'upgradeRound':'Converts a round saved with the older game field names (a, b, aName ...) to Black/White names; returns the same round when nothing changes.',
'addModerator':'Adds a moderator email to the moderators list.',
'removeModerator':'Removes a moderator email from the moderators list (and from the older admins list).',
'saveImportedProfiles':'Saves start dates and withdrawn-player profiles (name and start date) from an imported ladder.',
'workbookCellText':'Reads one cell of the uploaded workbook as text (dates become d/m/yyyy).',
'settingsKeptOnImport':'The ladder settings that survive when a new ladder is imported (reach, cutoff and so on).',
'startNextRound':'Moderator button handler: closes the round (applies results and inactivity) and opens the next one.',
'fullBackupData':'Builds the full JSON backup of every collection.',
'inactivityNote':'The note under Start Next Round that says who will be marked inactive or dropped.',
'inactiveSection':'Moderator Tools: the Inactive Players section (inactive now, soon, building).',
'currentPairingsView':'The Current Pairings tab: your game, deadlines, the ladder with results, and the pairing list.',
'currentLadderList':'The Ladder list shown on Current Pairings, with each game beside its players.',
'b64url':'Encodes bytes as URL-safe base64 (for the Lichess login code challenge).',
'randomString':'Random text for the Lichess login state and verifier.',
'redirectUri':'The address Lichess sends the player back to after logging in.',
'lichessLogout':'Forgets the Lichess login.',
'withOfficialNames':'Swaps typed names for the capitalisation Lichess reports.',
'ratingTag':'The " (1500)" Classical rating shown after a name, if known.',
'myEmail':'The signed-in moderator\'s email.',
'signIn':'Starts Google sign-in for moderators.',
'accountBar':'The Lichess login / signed-in line above the tabs.',
'downloadShim':'Stand-in for the artifact\'s download call (saves a file in an ordinary page).',
'moderatorsPanel':'Moderator Tools section for adding and removing moderators.',
'addAdmin':'Adds a moderator email to the admins list.',
'removeAdmin':'Removes a moderator email from the admins list.',
'plural':'"1 round" / "2 rounds".',
'earnedImmunity':'Players who earned immunity from last round\'s results (cached).',
'inactiveStreak':'How many rounds in a row a player has been inactive, counting back from a round.',
'currentChallengers':'The set of players who have issued a challenge this round.',
'inactiveLabel':'"Inactive" or "Inactive, strike 1/2" for a streak length.',
'tabIsOnThisPage':'True when a tab lives on the page that is open.',
}
FILEINFO={
'shared.js':('Shared copy','Loaded by every page: state, helpers, challenge and immunity rules, page frame (render, tabs), profile and round links.'),
'platform-artifact.js':('Artifact only','What differs inside Claude artifacts: the artifact database, downloads, no Lichess login.'),
'platform-site.js':('Shared by the GitHub pages','What differs on the GitHub site: Firebase data, Google sign-in for moderators, Lichess login and ratings.'),
'movement.js':('index.html, moderator.html','Ladder movement: the ladder as it will be after the round\'s results (ladderAfterResults) and the arrows that show each player\'s move, with their key.'),
'ladder.js':('index.html','Issue Challenges: your panel, challenge/bye/immunity actions, the ladder list.'),
'pairings.js':('index.html','Current Pairings tab.'),
'stats.js':('index.html','The Stats tab: Podium Stats, Biggest Jump, Crosstable, Records and Round Stats subtabs, and the round summaries behind them.'),
'rounds.js':('index.html','Past Rounds tab (a drop-down of rounds, showing one round at a time).'),
'profiles.js':('profile.html','Player profiles, search, rank chart, profile editing.'),
'watch.js':('index.html','Matchups To Watch: scores each game of the round for extra interest and lists the best ones on Current Pairings, with a sentence for each tag and a legend.'),
'colors.js':('moderator.html','Colors: who plays White. Challenger-plays-White or FIDE-style balancing, applied when pairings are saved; swapping colors; the settings box.'),
'moderator.js':('moderator.html','Moderator Tools: pairing algorithm, imports, exports, cards, players, results.'),
'boot.js':('Shared copy','Runs last on every page: reads the page address and starts the page.'),
}
def pages_of(f):
    if f in ('platform-artifact.js',): return 'artifact'
    ps=[p for p,fs in bm['site'].items() if f in fs]
    return ', '.join(p+'.html' for p in ps)
def lives(f):
    t=FILEINFO[f][0]
    return '%s · %s'%(f,t) if t in ('Shared copy','Artifact only','Shared by the GitHub pages') else '%s · %s page'%(f,t)
funcs=[];allsrc=''
for f in FILEINFO:
    allsrc+=open('src/'+f).read()+'\n'
    for d in parse(f): d['file']=f; d['doc']=d['doc'] or MISSING.get(d['name'],''); funcs.append(d)
def uses(n): return len(re.findall(r'\b'+n+r'\b',allsrc))
dead=[d['name'] for d in funcs if uses(d['name'])<=1 and d['name'] not in ('boot',)]
def short(t):
    t=t.strip()
    m=re.match(r'(.{20,260}?[.!?])(\s|$)',t)
    return m.group(1) if m else t[:260]
rows=[]
for d in funcs: rows.append(d)
css='''<style>:root{--bg:#fbfaf7;--fg:#222;--mut:#66665f;--line:#e2dfd6;--acc:#2f6f5e;--chip:#eef2ee;--warn:#a2490f}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#1a1c1b;--fg:#e8e8e3;--mut:#a0a099;--line:#34373a;--acc:#6fc0a8;--chip:#26302c;--warn:#e0985c;color-scheme:dark}}
:root[data-theme=dark]{--bg:#1a1c1b;--fg:#e8e8e3;--mut:#a0a099;--line:#34373a;--acc:#6fc0a8;--chip:#26302c;--warn:#e0985c;color-scheme:dark}
body{background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;margin:0;padding-block:24px 60px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
main{max-width:980px;margin:auto}h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:30px 0 6px;color:var(--acc)}p{margin:6px 0}.mut{color:var(--mut)}
.w{overflow-x:auto}table{border-collapse:collapse;width:100%;margin:6px 0}td,th{border-top:1px solid var(--line);padding:5px 8px;vertical-align:top;text-align:left}th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--mut)}
td.fn{font-family:ui-monospace,monospace;white-space:nowrap}td.wr{white-space:normal;overflow-wrap:anywhere}td.n{color:var(--mut);white-space:nowrap;font-size:13px}.dead td.fn{color:var(--warn)}.chip{background:var(--chip);border-radius:6px;padding:1px 7px;font-size:13px;white-space:nowrap}
input{font:inherit;padding:6px 10px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg);width:100%;max-width:380px;box-sizing:border-box}</style>'''
o=['<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ladder Code Guide</title>',css,'</head><body><main>']
o.append('<h1>Ladder Code Guide</h1><p><strong>Matches Claude artifact version %d.</strong></p>'%json.load(open('version.json'))['artifact'])
o.append('<p class="mut">Generated from the build map, so the file lists always match the code. %d functions in %d files. Descriptions come from the comment above each function.</p>'%(len(funcs),len(FILEINFO)))
o.append('<h2>How the pieces fit</h2><p>The code is plain scripts that share one global scope (no wrappers). A page loads some of the files, in this order, so a function can only be used by a page that loads the file it lives in. The Claude artifact loads everything in one page; the GitHub site has three pages so players never download the moderator tools.</p>')
o.append('<div class="w"><table><tr><th>Page</th><th>Files it loads, in order</th></tr>')
o.append('<tr><td class="fn">Artifact (one page)</td><td>%s</td></tr>'%', '.join('<span class="chip">%s</span>'%x for x in bm['artifact']))
for p,fs in bm['site'].items(): o.append('<tr><td class="fn">%s.html</td><td>%s</td></tr>'%(p,', '.join('<span class="chip">%s</span>'%x for x in fs)))
o.append('</table></div><p class="mut">Every GitHub page also loads <span class="chip">style.css</span> and <span class="chip">config.js</span>; moderator.html also loads the spreadsheet library.</p>')
def lk(*rows):
    return '<div class="w"><table><tr><th>Link</th><th>Opens</th></tr>'+''.join('<tr><td class="fn wr">%s</td><td>%s</td></tr>'%r for r in rows)+'</table></div>'
o.append('<h2>Page Links (#links)</h2><p>The part after the # in the address picks what a page shows. These work as bookmarks and as links to share.</p>')
o.append('<h3>GitHub site: index.html</h3>'+lk(
 ('index.html#ladder','Issue Challenges tab'),('index.html#pairings','Current Pairings tab'),('index.html#stats','Stats tab (opens Podium Stats)'),
 ('index.html#stats-podium','Stats tab, Podium Stats subtab'),('index.html#stats-jump','Stats tab, Biggest Jump subtab'),('index.html#stats-crosstable','Stats tab, Crosstable subtab'),('index.html#stats-wdl-records','Stats tab, W-D-L Records subtab'),('index.html#stats-rounds','Stats tab, Round Stats subtab showing All Rounds'),('index.html#stats-round-N','Stats tab, Round Stats subtab showing round N, for example #stats-round-3'),
 ('index.html#rounds','Past Rounds tab'),('index.html#round-N','Past Rounds showing round N, for example #round-3')))
o.append('<h3>GitHub site: profile.html</h3>'+lk(('profile.html#username','That player\'s profile (any capitals, Lichess username)'),('profile.html','Profile search box, or your own profile when you are logged in')))
o.append('<h3>GitHub site: moderator.html</h3>'+lk(
 ('moderator.html','Moderator Tools, Current Round subtab (Starting Workbook when there is no ladder yet)'),('moderator.html#current-round','Current Round'),('moderator.html#players','Add/Remove a Player'),
 ('moderator.html#inactive','Inactive Players'),('moderator.html#pairings','Run Pairings'),('moderator.html#cards','Yellow and Red Cards'),('moderator.html#past-rounds','Past Rounds'),
 ('moderator.html#workbook','Starting Workbook'),('moderator.html#export','Export/Restore'),('moderator.html#moderators','Moderators')))
o.append('<h3>Claude artifact (one page)</h3>'+lk(
 ('#stats, #stats-podium, #stats-jump, #stats-crosstable, #stats-wdl-records, #stats-rounds, #stats-round-N','Same as on the site'),('#round-N','Past Rounds showing round N'),('#profile-username','That player\'s profile'),
 ('#tools-current-round, #tools-players, #tools-inactive, #tools-pairings, #tools-cards, #tools-past-rounds, #tools-workbook, #tools-export','Moderator Tools subtabs (the same names as the site with a tools- prefix, so they stay apart from the other links)')))
o.append('<h2>The Files</h2><div class="w"><table><tr><th>File</th><th>Used By</th><th>What it holds</th><th>Size</th><th>Functions</th></tr>')
for f,(t,desc) in FILEINFO.items(): o.append('<tr><td class="fn">%s</td><td><span class="chip">%s</span></td><td>%s</td><td class="n">%s</td><td class="n">%d</td></tr>'%(f,html.escape(pages_of(f) or t),html.escape(desc),'%.1f KB'%(os.path.getsize('src/'+f)/1024),sum(1 for d in funcs if d['file']==f)))
o.append('</table></div>')
o.append('<h2>Possibly Unused</h2><p>%s</p>'%(', '.join('<span class="chip">%s</span>'%n for n in dead) if dead else 'None: every function is called from somewhere.'))
o.append('<h2>Every Function</h2>')
for f,(t,desc) in FILEINFO.items():
    fs=[d for d in funcs if d['file']==f]
    o.append('<h2 data-file="%s">%s <span class="chip">%s</span></h2><div class="w"><table><tr><th>Function</th><th>What it does</th><th>Line · size</th></tr>'%(f,f,html.escape(lives(f).split(' · ',1)[1])))
    for d in fs:
        o.append('<tr class="r%s" data-s="%s"><td class="fn">%s(%s)</td><td>%s</td><td class="n">line %d · %dL</td></tr>'%(' dead' if d['name'] in dead else '',html.escape((d['name']+' '+f+' '+d['doc']).lower()),d['name'],html.escape(d['args']),html.escape(short(d['doc'])),d['line'],d['size']))
    o.append('</table></div>')
o.append('</main></body></html>')
open('guide.html','w').write('\n'.join(o))
print(len(funcs),'dead:',dead)
