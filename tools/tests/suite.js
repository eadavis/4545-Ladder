/* 4545 Ladder test suite. Run: NODE_PATH=$(npm root -g) node suite.js [path-to-html] */
const { chromium } = require('playwright'); const fs=require('fs');
const file = process.argv[2] || 'chess-ladder.html';
let pass=0, fail=0; const failures=[];
function eq(name, got, want){ const g=JSON.stringify(got), w=JSON.stringify(want); if(g===w) pass++; else { fail++; failures.push(name+"\n    got:  "+g+"\n    want: "+w); } }
function ok(name, cond){ eq(name, !!cond, true); }
(async()=>{
 let s=fs.readFileSync(file,'utf8');
 const cssPath=require('path').join(require('path').dirname(require('path').resolve(file)),'style.css'); const cssText=fs.readFileSync(cssPath,'utf8'); const linked=s.includes('<link rel="stylesheet" href="style.css">'); if(linked) s=s.replace('<link rel="stylesheet" href="style.css">','<style>'+cssText+'</style>');
 if(s.includes('  startPage();\n})();')) s=s.replace('  startPage();\n})();',`window.__s={ev:function(c){return eval(c);}};\n})();`); else { const k=s.lastIndexOf('\nstartPage();\n'); if(k<0) throw new Error('no startPage call to replace'); s=s.slice(0,k)+'\nwindow.__s={ev:function(c){return (0,eval)(c);}};\n'+s.slice(k+'\nstartPage();\n'.length); }
 fs.writeFileSync('suite.tmp.html','<meta charset="utf-8">'+s);
 const b=await chromium.launch(); const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.route('https://**',r=>r.fulfill({body:''}));
 await p.goto('file://'+process.cwd()+'/suite.tmp.html');
 const E=(c)=>p.evaluate(c=>__s.ev(c),c);
 const setup=async(o)=>E(`(function(o){ ladder=o.ladder||null; challenges=o.challenges||[]; byesAndRevocations=o.byesAndRevocations||[]; pairingsDocs=o.pairings||[]; cardDocs=[]; inactivityDocs=[]; profileDocs=[]; earnedImmunityCache=null; actCache=null; })(${JSON.stringify(o)})`);
 const ids=['p1','p2','p3','p4','p5','p6','p7','p8'];
 const mkLadder=(extra)=>Object.assign({round:3,challengeReach:3,players:ids.map(i=>({id:i,name:i.toUpperCase(),earnedImmune:false}))},extra||{});
 const ch=(c,t,n)=>({id:'c'+(n||c+t),challengerId:c,targetId:t,at:n||1,preference:1});

 /* ---- results ---- */
 const rk=await E(`['1-0','0-1','0.5-0.5','½-½','1F-0F','0F-1F','0F-0F','1x-0x','1-1','abc',''].map(function(r){return [normalizeResult(r),readResult(r).kind,readResult(r).forfeit];})`);
 eq('normalizeResult/readResult', rk, [['1-0','win',false],['0-1','loss',false],['0.5-0.5','draw',false],['0.5-0.5','draw',false],['1F-0F','win',true],['0F-1F','loss',true],['0F-0F','noFault',true],['1F-0F','win',true],['',null,false],['',null,false],['',null,false]]);

 /* ---- time handling ---- */
 eq('parseUtcTime valid', await E(`parseUtcTime("2026-11-27 20:00")`), {status:'ok',time:Date.UTC(2026,10,27,20,0)});
 eq('parseUtcTime empty', await E(`parseUtcTime("")`), {status:'empty'});
 eq('parseUtcTime bad hour', await E(`parseUtcTime("2026-11-27 25:00")`), {status:'invalid'});
 eq('parseUtcTime bad format', await E(`parseUtcTime("27/11/2026")`), {status:'invalid'});
 const dc=await E(`defaultChallengeCutoff()`); const dd=new Date(dc);
 ok('defaultChallengeCutoff is Friday 20:00 UTC', dd.getUTCDay()===5 && dd.getUTCHours()===20 && dd.getUTCMinutes()===0);
 ok('defaultChallengeCutoff in the next 7 days', dc>Date.now() && dc<=Date.now()+7*864e5+1000);

 /* ---- who may challenge ---- */
 await setup({ladder:mkLadder()});
 const why=(a,t)=>E(`(function(){var d=challengeState();return whyCannotChallenge(players()[indexOf("${a}")],players()[indexOf("${t}")],d);})()`);
 eq('whyCannotChallenge: within reach', await why('p5','p3'), null);
 eq('whyCannotChallenge: at max reach', await why('p5','p2'), null);
 eq('whyCannotChallenge: out of reach', await why('p6','p2'), 'Out of reach.');
 eq('whyCannotChallenge: cannot challenge down', await why('p2','p5'), 'Out of reach.');
 await setup({ladder:mkLadder(),pairings:[{round:2,pairs:[{blackId:'p3',whiteId:'p5',result:'1-0'}]}]});
 eq('whyCannotChallenge: no immediate rematch', await why('p5','p3'), "You cannot repeat a pairing until one of you plays a different opponent.");
 await setup({ladder:mkLadder(),byesAndRevocations:[{id:'m1',type:'bye',playerId:'p5',round:3,at:1}]});
 eq('whyCannotChallenge: on a bye', await why('p5','p3'), 'You requested a bye this round.');

 /* ---- pairing algorithm ---- */
 const pairing=async(o,forced,banned)=>{ await setup(o); return E(`(function(){var r=computePairings(challengeState(),${JSON.stringify(forced||[])},${JSON.stringify(banned||[])});return {pairs:r.pairs.map(function(x){return x.targetId+"<"+x.challengerId;}),unpaired:r.unpaired.map(function(u){return u.id+": "+u.reasons.join("; ");}),byes:r.byes};})()`); };
 let r=await pairing({ladder:mkLadder(),challenges:[ch('p5','p3'),ch('p7','p6')]});
 eq('pairing: two simple challenges', r.pairs, ['p3<p5','p6<p7']);
 r=await pairing({ladder:mkLadder(),challenges:[ch('p5','p3'),ch('p6','p3')]});
 eq('pairing: one target gets one challenger (higher ranked first)', r.pairs, ['p3<p5']);
 ok('pairing: the other challenger is listed unpaired', r.unpaired.length===1 && /^p6/.test(r.unpaired[0]));
 r=await pairing({ladder:mkLadder({players:ids.map(i=>({id:i,name:i,earnedImmune:i==='p3'}))}),challenges:[ch('p5','p3')]});
 eq('pairing: immune player cannot be paired', r.pairs, []); ok('pairing: reason mentions immune', /immune/.test(r.unpaired[0]||''));
 r=await pairing({ladder:mkLadder({players:ids.map(i=>({id:i,name:i,earnedImmune:i==='p3'}))}),challenges:[ch('p5','p3')],byesAndRevocations:[{id:'m',type:'revoke',playerId:'p3',at:5}]});
 eq('pairing: revoked immunity can be challenged', r.pairs, ['p3<p5']);
 r=await pairing({ladder:mkLadder(),challenges:[ch('p5','p3')],byesAndRevocations:[{id:'m',type:'bye',playerId:'p3',round:3,at:1}]});
 eq('pairing: player on a bye is not paired', r.pairs, []);
 r=await pairing({ladder:mkLadder(),challenges:[ch('p3','p1'),ch('p2','p1',2)],pairings:[{round:2,pairs:[{blackId:'p1',whiteId:'p3',result:'1-0'}]}]});
 eq('pairing: blocks immediate repeat, uses the other challenge', r.pairs, ['p1<p2']);
 r=await pairing({ladder:mkLadder(),challenges:[ch('p4','p3')],pairings:[{round:2,pairs:[{blackId:'p3',whiteId:'p5',result:'1-0'}]}]});
 eq('pairing: player challenged last round is immune this round', r.pairs, []);
 r=await pairing({ladder:mkLadder(),challenges:[ch('p6','p2')]});
 eq('pairing: out-of-reach challenge not paired', r.pairs, []);
 r=await pairing({ladder:mkLadder(),challenges:[]},[{challengerId:'p6',targetId:'p4'}]);
 eq('pairing: manual forced pair', r.pairs, ['p4<p6']);
 r=await pairing({ladder:mkLadder(),challenges:[ch('p5','p3')]},[],[{challengerId:'p5',targetId:'p3'}]);
 eq('pairing: banned pair is skipped', r.pairs, []);
 r=await pairing({ladder:mkLadder(),challenges:[ch('p5','p3',1),Object.assign(ch('p5','p4',2),{preference:2})]});
 eq('pairing: first preference wins', r.pairs, ['p3<p5']);

 /* ---- applying results ---- */
 const after=async(pairs)=>{ await setup({ladder:mkLadder()}); return E(`ladderAfterResults({pairs:${JSON.stringify(pairs)}}).map(function(p){return p.id;}).join("")`); };
 eq('ladderAfterResults: win jumps above opponent', await after([{blackId:'p3',whiteId:'p5',blackRank:3,result:'1-0'}]), 'p1p2p5p3p4p6p7p8'.replace(/p/g,'p').split('p').join('p'));
 eq('ladderAfterResults: draw lands just below', await after([{blackId:'p3',whiteId:'p5',blackRank:3,result:'0.5-0.5'}]), 'p1p2p3p5p4p6p7p8');
 eq('ladderAfterResults: loss changes nothing', await after([{blackId:'p3',whiteId:'p5',blackRank:3,result:'0-1'}]), 'p1p2p3p4p5p6p7p8');
 eq('ladderAfterResults: no-fault forfeit changes nothing', await after([{blackId:'p3',whiteId:'p5',blackRank:3,result:'0F-0F'}]), 'p1p2p3p4p5p6p7p8');
 eq('ladderAfterResults: forfeit win counts as a win', await after([{blackId:'p3',whiteId:'p5',blackRank:3,result:'1F-0F'}]), 'p1p2p5p3p4p6p7p8');
 eq('ladderAfterResults: two games, higher pairing first', await after([{blackId:'p2',whiteId:'p4',blackRank:2,result:'1-0'},{blackId:'p6',whiteId:'p8',blackRank:6,result:'1-0'}]), 'p1p4p2p3p5p8p6p7');

 /* ---- inactivity ---- */
 const lad2=mkLadder({round:8});
 const roundsWith=(n,playing)=>{ const docs=[]; for(let R=1;R<=n;R++) docs.push({round:R,start:Object.fromEntries(ids.map((i,k)=>[i,k+1])),pairs:[{blackId:'p1',whiteId:'p2',result:'1-0'}].concat(playing?[]:[]),challengers:['p2']}); return docs; };
 await setup({ladder:lad2,pairings:roundsWith(7)});
 eq('inactiveStreak: p8 idle 7 rounds', await E(`inactiveStreak("p8",7,null)`), 7);
 eq('inactiveStreak: p2 active every round', await E(`inactiveStreak("p2",7,null)`), 0);
 eq('standingStreak equals streak through last round', await E(`standingStreak("p8")`), 7);
 await setup({ladder:mkLadder({round:5}),pairings:roundsWith(4)});
 let ai=await E(`(function(){var r=applyInactivity(players(),new Set());return {order:r.players.map(function(p){return p.id;}).join(""),ev:r.events.map(function(e){return e.type+":"+e.playerId;})};})()`);
 ok('applyInactivity: strike for 4 idle rounds', ai.ev.indexOf('strike:p8')>=0 || ai.ev.indexOf('strike:p7')>=0);
 await setup({ladder:mkLadder({round:7}),pairings:roundsWith(6)});
 ai=await E(`(function(){var r=applyInactivity(players(),new Set());return {order:r.players.map(function(p){return p.id;}).join(""),ev:r.events.map(function(e){return e.type+":"+e.playerId;})};})()`);
 ok('applyInactivity: removed after 6 idle rounds', ai.ev.indexOf('removed:p8')>=0 && ai.order.indexOf('p8')<0);
 ok('applyInactivity: active players stay', ai.order.indexOf('p1')>=0 && ai.order.indexOf('p2')>=0);
 await setup({ladder:mkLadder({round:7}),pairings:roundsWith(6)});
 ok('applyInactivity: a challenge this round saves the player', await E(`applyInactivity(players(),new Set(["p8"])).players.some(function(p){return p.id==="p8";})`));

 /* ---- ladder file / paste import ---- */
 const rp=async(rows)=>E(`playersFromRows(${JSON.stringify(rows)}).players.map(function(p){return p.name+(p.earnedImmune?"*":"");}).join("|")`).catch(e=>'ERR');
 eq('playersFromRows: header, rank order', await rp([['Rank','Name','Immune'],['2','Bea','no'],['1','Al','yes']]), 'Al*|Bea');
 eq('playersFromRows: no header, names only keeps order', await rp([['Cy'],['Di']]), 'Cy|Di');
 eq('playersFromRows: rank+name no header', await rp([['2','Bea'],['1','Al']]), 'Al|Bea');
 eq('parseStartDate: iso, day/month/year, bad', await E(`[parseStartDate("2025-11-18"),parseStartDate("8/1/2026"),parseStartDate("31/02/2026"),parseStartDate("soon"),parseStartDate("")]`), ['2025-11-18','2026-01-08',null,null,null]);
 const pw=await E(`(function(){var r=playersFromRows([["Rank","Name","Immune","Start Date"],["2","Bea","no",""],["W","Cy","","2025-11-18"],["1","Al","yes","18/11/2025"],["w","Di","",""]]);return {players:r.players.map(function(p){return p.id+(p.earnedImmune?"*":"");}),withdrawn:r.withdrawn.map(function(p){return p.id;}),starts:r.starts,dups:r.dups};})()`);
 eq('playersFromRows: W rank is withdrawn, left off the ladder', [pw.players,pw.withdrawn], [['al*','bea'],['cy','di']]);
 eq('playersFromRows: start dates by player id', pw.starts, {al:'2025-11-18',cy:'2025-11-18'});
 eq('playersFromRows: a bad start date is an error that names the player', await E(`(function(){try{playersFromRows([["Rank","Name","Start Date"],["1","Al","someday"]]);return "no error";}catch(e){return e.message;}})()`), "The start date for Al (someday) isn't a date. Use YYYY-MM-DD or day/month/year.");
 eq('playersFromRows: no header, W first row', await E(`playersFromRows([["W","Cy"],["1","Al"]]).withdrawn.length`), 1);
 await setup({ladder:mkLadder()});
 await E(`window.__w=[]; db={doc:function(p){return {set:function(d){window.__w.push([p,d]);return Promise.resolve();}};}};`);
 await E(`saveImportedProfiles({starts:{p1:"2025-11-18",cy:"2025-10-01"},withdrawn:[{id:"cy",name:"Cy Fox"},{id:"di",name:"Di"}]})`); await p.waitForTimeout(150);
 eq('saveImportedProfiles: start dates and withdrawn profiles, one write each', (await E(`window.__w`)).map(w=>[w[0],w[1].startDate||null,w[1].name||null]), [['profiles/p1','2025-11-18',null],['profiles/cy','2025-10-01','Cy Fox'],['profiles/di',null,'Di']]);
 eq('knownNames: a withdrawn profile name is found', await E(`(function(){profileDocs=[{id:"cy",name:"Cy Fox"}];return [knownPlayerName("cy"),profilesSheetRows().length>1];})()`), ['Cy Fox',true]);
 eq('parseDelimitedText: tabs', await E(`JSON.stringify(parseDelimitedText("a\\tb\\n1\\t2"))`), JSON.stringify([["a","b"],["1","2"]]));
 eq('parseDelimitedText: quoted comma', await E(`JSON.stringify(parseDelimitedText('a,"b,c"\\n1,2'))`), JSON.stringify([["a","b,c"],["1","2"]]));
 eq('playerIdFromUsername', await E(`[playerIdFromUsername("Jordan Reyes"),playerIdFromUsername("  O'Neil_99 "),playerIdFromUsername("")]`), ['jordan-reyes','o-neil-99','player']);

 /* ---- workbook import (stand-in for the spreadsheet library) ---- */
 await setup({ladder:mkLadder()});
 const wbres=await E(`(function(){
   function C(v){return {t:typeof v==="number"?"n":"s",v:v,w:String(v)};}
   function mk(rows){var ws={},mr=0,mc=0;rows.forEach(function(r,i){r.forEach(function(v,j){if(v==null)return;ws[String.fromCharCode(65+j)+(i+1)]=C(v);mr=Math.max(mr,i);mc=Math.max(mc,j);});});ws["!ref"]="A1:"+String.fromCharCode(65+mc)+(mr+1);return ws;}
   window.XLSX={utils:{decode_range:function(r){var m=/^A1:([A-Z])(\\d+)$/.exec(r);return {s:{r:0,c:0},e:{r:Number(m[2])-1,c:m[1].charCodeAt(0)-65}};},encode_cell:function(o){return String.fromCharCode(65+o.c)+(o.r+1);}},SSF:{is_date:function(){return false;}}};
   startingWorkbook={name:"t.xlsx",wb:{SheetNames:["LADDER","Round 1"],Sheets:{LADDER:mk([["Ranking","Username","Immunity"],[1,"Al","Y"],[2,"Bea"]]),"Round 1":mk([["Pairing","White","","Black","Result","","Link","","","Rank","Name"],[1,"Bea","","Al","1","0","https://lichess.org/x","","","",""],["","","","","","","","","",1,"Al"],["","","","","","","","","",2,"Bea"]])}}};
   var rows=workbookRows("round 1");
   return {tabs:workbookTabNames(),round:readRoundTab(rows),start:readStartingRanks(rows),ladder:playersFromRows(workbookRows("LADDER")).players.map(function(p){return p.name;})};
 })()`);
 eq('workbook: tab names', wbres.tabs, ['LADDER','Round 1']);
 eq('workbook: round tab game', [wbres.round[0].blackName,wbres.round[0].whiteName,wbres.round[0].result,wbres.round[0].link,wbres.round[0].blackRank,wbres.round[0].whiteRank], ['Al','Bea','1-0','https://lichess.org/x',1,2]);
 eq('workbook: starting ranks', wbres.start, {al:1,bea:2});
 eq('workbook: ladder tab', wbres.ladder, ['Al','Bea']);
 eq('workbook: unknown tab is an error', await E(`(function(){try{workbookRows("Nope");return "no error";}catch(e){return e.message;}})()`), 'The workbook has no tab named Nope.');
 eq('workbook: no file chosen is an error', await E(`(function(){var w=startingWorkbook;startingWorkbook=null;try{workbookTabNames();return "no error";}catch(e){startingWorkbook=w;return e.message;}})()`), 'Choose the Excel file first, under Starting Workbook.');
 /* the three imports, with the database stubbed */
 await E(`window.__w=[]; db={doc:function(p){return {set:function(d){window.__w.push(["set",p,d]);return Promise.resolve();},update:function(d){window.__w.push(["update",p,d]);return Promise.resolve();}};}}; viewingAsModerator=true; isModerator=true; canWrite=true; toast=function(){};`);
 await E(`importLadderFromWorkbook()`); await p.waitForTimeout(200);
 eq('import ladder writes the players', (await E(`window.__w`)).map(w=>[w[1],w[2].players.map(q=>q.id+(q.earnedImmune?'*':'')).join(','),w[2].source]), [['ladder/current','al*,bea','workbook']]);
 await E(`window.__w=[]; importPastRoundsFromWorkbook()`); await p.waitForTimeout(250);
 eq('import rounds: saves the finished round and moves the ladder to the next one', (await E(`window.__w`)).map(w=>[w[0],w[1],w[2].round]), [['set','pairings/round-1',1],['update','ladder/current',2]]);

 /* ---- round close checks ---- */
 await setup({ladder:mkLadder()});
 eq('gamesMissingInfo: result needs link', (await E(`gamesMissingInfo({pairs:[{blackId:"p1",whiteId:"p2",blackName:"P1",whiteName:"P2",result:"1-0",link:""}]})`)).length>0, true);
 eq('gamesMissingInfo: forfeit needs no link', await E(`gamesMissingInfo({pairs:[{blackId:"p1",whiteId:"p2",blackName:"P1",whiteName:"P2",result:"1F-0F",link:""}]})`), []);

 /* ---- saving cutoff and deadlines (database stubbed) ---- */
 await setup({ladder:mkLadder({cutoff:Date.UTC(2026,10,27,20,0)})});
 await E(`window.__w=[]; db={doc:function(p){return {update:function(d){window.__w.push([p,d]);return Promise.resolve();},set:function(d){window.__w.push([p,d]);return Promise.resolve();}};}}; viewingAsModerator=true; isModerator=true; canWrite=true;`);
 const save=async(code)=>{ await E(`window.__w=[]; ${code}`); await p.waitForTimeout(150); return E(`window.__w`); };
 eq('save cutoff: valid text', await save(`cutoffDraft="2026-12-04 18:30"; saveChallengeCutoff();`), [['ladder/current',{cutoff:Date.UTC(2026,11,4,18,30)}]]);
 let w=await save(`cutoffDraft=""; saveChallengeCutoff();`);
 ok('save cutoff: empty uses the default Friday', w.length===1 && new Date(w[0][1].cutoff).getUTCDay()===5);
 eq('save cutoff: invalid text writes nothing', await save(`cutoffDraft="soon"; saveChallengeCutoff();`), []);
 eq('save deadline: valid', await save(`contactByDraft="2026-11-30 20:00"; saveGameDeadlines("contactBy");`), [['ladder/current',{contactBy:Date.UTC(2026,10,30,20,0)}]]);
 eq('save deadline: empty clears to default', await save(`finishByDraft=""; saveGameDeadlines("finishBy");`), [['ladder/current',{finishBy:null}]]);
 eq('save deadline: invalid writes nothing', await save(`finishByDraft="25:00"; saveGameDeadlines("finishBy");`), []);

 /* ---- save new standings ---- */
 await setup({ladder:mkLadder(),pairings:[{round:3,pairs:[{blackId:'p3',whiteId:'p5',blackName:'P3',whiteName:'P5',blackRank:3,whiteRank:5,result:'1-0',link:'https://lichess.org/a'}]}]});
 await E(`window.__w=[]; db={doc:function(p){return {update:function(d){window.__w.push([p,d]);return Promise.resolve();}};}}; viewingAsModerator=true; isModerator=true; canWrite=true;`);
 let txt=await E(`pairingsAndResultsSection().textContent`);
 ok('standings button and warning shown', /Save new standings/.test(txt) && /not see the change until the next round is started/.test(txt));
 await E(`saveNewStandings()`); await p.waitForTimeout(150);
 eq('saveNewStandings stores the new order', (await E(`window.__w`)).map(w=>[w[0],w[1].nextLadder.join('')]), [['pairings/round-3','p1p2p5p3p4p6p7p8']]);
 await setup({ladder:mkLadder(),pairings:[{round:3,pairs:[{blackId:'p3',whiteId:'p5',blackName:'P3',whiteName:'P5',result:'',link:''}]}]});
 await E(`window.__w=[]`); await E(`saveNewStandings()`); await p.waitForTimeout(150);
 eq('saveNewStandings refuses while a result is missing', await E(`window.__w`), []);

 /* ---- starting the next round (database stubbed, writes recorded in order) ---- */
 const startSetup=async(failPaths)=>{
   await setup({ladder:mkLadder({round:3}),challenges:[ch('p5','p3',1),ch('p6','p4',2)],pairings:[{round:3,nextLadder:ids,pairs:[{blackId:'p3',whiteId:'p5',blackName:'P3',whiteName:'P5',blackRank:3,whiteRank:5,result:'1F-0F'}]}]});
   await E(`window.__w=[]; window.__msgs=[]; toast=function(t,e){window.__msgs.push((e?"ERR: ":"")+t);}; db={doc:function(p){function w(k,d){window.__w.push([k,p]);return ${JSON.stringify(failPaths)}.indexOf(p)>=0?Promise.reject(new Error("boom")):Promise.resolve();}; return {set:function(d){return w("set",d);},update:function(d){return w("update",d);},delete:function(){return w("delete");}};}}; viewingAsModerator=true; isModerator=true; canWrite=true; nextRoundCutoffDraft=null;`);
   await E(`startNextRound()`); await p.waitForTimeout(250);
   return { w: await E(`window.__w.map(function(x){return x[0]+" "+x[1];})`), msgs: await E(`window.__msgs`) };
 };
 let st=await startSetup([]);
 const iL=st.w.indexOf('update ladder/current');
 ok('start round: ladder is updated', iL>=0);
 ok('start round: pairings saved before the ladder, clean-up after', st.w.indexOf('update pairings/round-3')<iL && st.w.indexOf('delete challenges/c1')>iL);
 eq('start round: both old challenges deleted', st.w.filter(x=>x.startsWith('delete challenges/')).length, 2);
 ok('start round: success message', /Round 4 started/.test(st.msgs.join('|')));
 st=await startSetup(['challenges/c2']);
 ok('start round: a failed delete does not undo the new round', st.w.indexOf('update ladder/current')>=0);
 eq('start round: the other challenge is still deleted', st.w.filter(x=>x==='delete challenges/c1').length, 1);
 ok('start round: failed clean-up is reported', /has started, but clean-up did not finish.*1 old challenge was not cleared/.test(st.msgs.join('|')));
 st=await startSetup(['pairings/round-3']);
 eq('start round: failure before the ladder update changes nothing else', st.w, ['update pairings/round-3']);
 ok('start round: that failure is reported as an error', /ERR/.test(st.msgs.join('|')));

 /* ---- inactivity records: retry and manual form ---- */
 const inactStub=async(failPaths)=>E(`window.__w=[]; window.__msgs=[]; window.__fail=${JSON.stringify(failPaths)}; toast=function(t,e){window.__msgs.push((e?"ERR: ":"")+t);}; db={doc:function(p){function w(k,d){window.__w.push([k,p,d]);return window.__fail.indexOf(p)>=0?Promise.reject(new Error("boom")):Promise.resolve();}; return {set:function(d){return w("set",d);},update:function(d){return w("update",d);},delete:function(){return w("delete");}};}}; viewingAsModerator=true; isModerator=true; canWrite=true; nextRoundCutoffDraft=null; unsavedInactivity=[];`);
 await setup({ladder:mkLadder({round:7}),pairings:roundsWith(6)});
 await inactStub(['inactivity/r7-p8']);
 await E(`startNextRound()`); await p.waitForTimeout(250);
 eq('unsaved record is remembered', await E(`unsavedInactivity.map(function(u){return u.round+":"+u.ev.playerId+":"+u.ev.type;})`), ['7:p8:removed']);
 ok('failure message offers the retry', /retry the inactivity records/.test((await E(`window.__msgs`)).join('|')));
 ok('warning banner is shown with a retry button', (await E(`unsavedInactivityWarning().textContent`)).indexOf('Retry saving inactivity records')>=0);
 await E(`window.__fail=[]; window.__w=[]; retryInactivityRecords()`); await p.waitForTimeout(250);
 eq('retry writes the record under the same id', (await E(`window.__w`)).map(w=>[w[0],w[1],w[2].type,w[2].playerId,w[2].round]), [['set','inactivity/r7-p8','removed','p8',7]]);
 eq('retry clears the unsaved list', await E(`unsavedInactivity.length`), 0);
 eq('no banner once everything is saved', await E(`unsavedInactivityWarning()`), null);
 /* manual form */
 await setup({ladder:mkLadder({round:5}),pairings:roundsWith(4)}); await inactStub([]);
 await E(`inactivityDocs=[]; inactivityDraft={playerId:"p8",type:"strike2",round:"4",rank:"8"}; saveInactivityRecord(false)`); await p.waitForTimeout(200);
 eq('form: strike record saved', (await E(`window.__w`)).map(w=>[w[1],w[2].type,w[2].strike,w[2].round,w[2].rank,w[2].name]), [['inactivity/r4-p8','strike',2,4,8,'P8']]);
 await E(`window.__w=[]; inactivityDocs=[{id:"r4-p8",type:"strike",strike:2,round:4,playerId:"p8",name:"P8"}]; inactivityDraft={playerId:"p8",type:"removed",round:"4",rank:"8"}; saveInactivityRecord(false)`); await p.waitForTimeout(200);
 eq('form: an existing record asks before replacing', [await E(`confirmKey`), await E(`window.__w.length`)], ['inacreplace',0]);
 await E(`saveInactivityRecord(true)`); await p.waitForTimeout(200);
 eq('form: replacing writes the new record', (await E(`window.__w`)).map(w=>[w[1],w[2].type]), [['inactivity/r4-p8','removed']]);
 await E(`window.__w=[]; inactivityDraft={playerId:"p8",type:"removed",round:"4",rank:""}; saveInactivityRecord(true)`); await p.waitForTimeout(200);
 eq('form: removal needs a rank', await E(`window.__w.length`), 0);
 await E(`inactivityDraft={playerId:"",type:"strike1",round:"",rank:""}; saveInactivityRecord(false)`); await p.waitForTimeout(100);
 eq('form: needs a player', await E(`window.__w.length`), 0);
 eq('form never touches the ladder', await E(`window.__w.some(function(w){return w[1]==="ladder/current";})`), false);

 /* ---- past rounds and current pairings ---- */
 const doc2={round:2,start:Object.fromEntries(ids.map((i,k)=>[i,k+1])),pairs:[{blackId:'p2',whiteId:'p4',blackName:'P2',whiteName:'P4',blackRank:2,whiteRank:4,result:'1-0',pairingNumber:'1'},{blackId:'p3',whiteId:'p6',blackName:'P3',whiteName:'P6',blackRank:3,whiteRank:6,result:'0-1',pairingNumber:'2'},{blackId:'p1',whiteId:'p5',blackName:'P1',whiteName:'P5',blackRank:1,whiteRank:5,result:'0.5-0.5'},{blackId:'p7',whiteId:'p8',blackName:'P7',whiteName:'P8',result:'1F-0F'},{blackId:'p1',whiteId:'p2',blackName:'P1',whiteName:'P2',result:'0F-0F',source:'repairing'},{blackId:'p4',whiteId:'p6',blackName:'P4',whiteName:'P6',result:''}],nextLadder:['p1','p6','p2','p3','p5','p4','p7','p8']};
 await setup({ladder:mkLadder({round:3}),pairings:[doc2]});
 const si=await E(`(function(){var i=summarizeRound(pairingsDocs[0]);return {round:i.round,ww:i.whiteWins,bw:i.blackWins,dr:i.draws,nr:i.noFaultForfeits,pend:i.pendingResult,ff:i.forfeitedGames,jumps:i.jumps.map(function(u){return u.winner+":"+u.gap;}),first:i.isFirstLoadedRound,count:i.playerCount,g0:[i.games[0].whiteId,i.games[0].blackId,i.games[0].whiteRank,i.games[0].blackRank]};})()`);
 eq('summarizeRound: counts', [si.round,si.ww,si.bw,si.dr,si.nr,si.pend,si.ff], [2,2,1,1,1,1,1]);
 eq('summarizeRound: a lower-ranked winner is a jump', si.jumps, ['P4:2','P8:1']);
 eq('summarizeRound: white is the challenger', si.g0, ['p4','p2',4,2]);
 eq('summarizeRound: player count and first round', [si.count,si.first], [8,true]);
 ok('Past Rounds tab renders the round', (await E(`pastRoundsView().textContent`)).indexOf('Round 2')>=0);
 ok('Round stats render', (await E(`roundStatsView(summarizeRound(pairingsDocs[0])).textContent`)).indexOf('Biggest Jump')>=0);
 ok('Round records render', (await E(`roundRecordsView([summarizeRound(pairingsDocs[0])]).textContent`)).indexOf('Most pairings')>=0);
 eq('firstFullyRecordedRound: falls back to the current round', await E(`firstFullyRecordedRound()`), 2);
 await E(`pairingsDocs[0].source='workbook'`); eq('firstFullyRecordedRound: none recorded uses the current round', await E(`firstFullyRecordedRound()`), 3);
 const gp=await E(`(function(){var g=doc=>0;var games=[{blackId:"p1",whiteId:"p2",blackName:"P1",whiteName:"P2"},{blackId:"p1",whiteId:"p5",blackName:"P1",whiteName:"P5",source:"repairing"}];var x=gameForPlayer(games,"p1"),y=gameForPlayer(games,"p2"),z=gameForPlayer(games,"p9");return [x.white,x.opponentId,y.white,y.opponentName,z];})()`);
 eq('gameForPlayer: repairing replaces the original game, colors correct', gp, [false,'p5',true,'P1',null]);
 await E(`playingAsId=null`);
 const pt=await E(`(function(){var d={pairs:[{blackId:"p3",whiteId:"p5",blackName:"P3",whiteName:"P5",blackRank:3,whiteRank:5,result:"1-0",link:"https://lichess.org/abc",scheduled:Date.UTC(2026,11,14,18,0)},{blackId:"p1",whiteId:"p2",blackName:"P1",whiteName:"P2",scheduled:Date.UTC(2026,11,14,18,0)},{blackId:"p4",whiteId:"p6",blackName:"P4",whiteName:"P6"},{blackId:"p7",whiteId:"p8",blackName:"P7",whiteName:"P8",result:"1F-0F"}],byes:[]};var t=currentPairingsTable(d);var rows=[].map.call(t.querySelectorAll("tbody tr"),function(r){return [].map.call(r.children,function(x){return x.textContent;});});return {heads:[].map.call(t.querySelectorAll("th"),x=>x.textContent),rows:rows,link:!!t.querySelector("a[href='https://lichess.org/abc']"),none:currentPairingsTable({pairs:[]})}})()`);
 eq('pairings table: column headers', pt.heads, ['Matchups To Watch','White','','Black','Result']);
 eq('pairings table: a finished game shows its result, not its time', pt.rows[0], ['','P5 (#5)','VS','P3 (#3)','1-0']);
 eq('pairings table: an unfinished scheduled game shows its time', pt.rows[1], ['','P2','VS','P1','Mon 2026-12-14 18:00 UTC']);
 eq('pairings table: an unscheduled game shows a dash', pt.rows[2], ['','P6','VS','P4','-']);
 eq('pairings table: a forfeit shows its result without a link', pt.rows[3], ['','P8','VS','P7','1F-0F']);
 ok('pairings table: the result links to the game', pt.link); eq('pairings table: hidden with no pairings', pt.none, null);
 const cl=await E(`currentLadderList(pairingsDocs[0]).textContent`);
 ok('The Ladder shows a forfeit win and a no-fault forfeit', /Win \(by forfeit\)|Loss \(by forfeit\)/.test(cl) && /No-fault forfeit/.test(cl));

 /* ---- moderator pairing tools ---- */
 await setup({ladder:mkLadder({round:3}),challenges:[ch('p5','p3',1),ch('p7','p6',2),ch('p8','p6',3)]});
 await E(`window.__w=[]; db={doc:function(p){return {set:function(d){window.__w.push(["set",p,d]);return Promise.resolve();},update:function(d){window.__w.push(["update",p,d]);return Promise.resolve();},delete:function(){window.__w.push(["delete",p]);return Promise.resolve();}};}}; viewingAsModerator=true; isModerator=true; canWrite=true; toast=function(){}; pairingAttempts=[]; lastAttemptNumber=0; chosenOpponent={}; reselectOpenFor={};`);
 ok('Run Pairings section renders', (await E(`runPairingsSection(challengeState()).textContent`)).indexOf('How Pairings Are Chosen')>=0);
 await E(`lastAttemptNumber=1; pairingAttempts=[{n:1,res:computePairings(challengeState(),[])}]; render()`);
 eq('attempt 1 pairs', await E(`pairingAttempts[0].res.pairs.map(function(x){return x.targetId+"<"+x.challengerId;})`), ['p3<p5','p6<p7']);
 ok('attempt shows a Save This Set button and the unpaired player', (await E(`attemptSection(pairingAttempts[0],null,true).textContent`)).indexOf('Save this set')>=0 && (await E(`attemptSection(pairingAttempts[0],null,true).textContent`)).indexOf('P8 (#8) did not get a pairing')>=0);
 await E(`addPairingAttempt([{challengerId:"p8",targetId:"p6"}],[])`); 
 eq('rerun with a forced pair adds attempt 2', await E(`[pairingAttempts.length,lastAttemptNumber,pairingAttempts[1].res.pairs.map(function(x){return x.targetId+"<"+x.challengerId;}).join(",")]`), [2,2,'p3<p5,p6<p8']);
 eq('offerable opponents for a challenger', await E(`offerableOpponents("p7",challengeState(),[],[],null).map(function(q){return q.id;})`), ['p6']);
 eq('banning a pair removes the offer', await E(`offerableOpponents("p7",challengeState(),[],[{challengerId:"p7",targetId:"p6"}],null).length`), 0);
 ok('adjust-pairing buttons render', (await E(`adjustPairing(pairingAttempts[0],pairingAttempts[0].res.pairs[0],0,challengeState(),{},[]).textContent`)).indexOf('Reselect')>=0);
 eq('opponent options are tagged', await E(`opponentChoiceOptions("p7",[players()[5]],"p6",{p6:"P1"}).map(function(o){return o.textContent;})`), ['#6  P6 (currently paired with P1)']);
 eq('chosenOpponentFor keeps a valid choice, else the first', await E(`chosenOpponent={k:"p5"};[chosenOpponentFor("k",[{id:"p4"},{id:"p5"}]),chosenOpponentFor("k",[{id:"p4"}]),chosenOpponentFor("k",[])]`), ['p5','p4','']);
 /* manual pairings */
 await E(`manualPairList=[]; manualDraft={challengerId:"p5",targetId:"p3"}; addManualPairToList()`);
 eq('manual pair added to the list', await E(`manualPairList`), [{challengerId:'p5',targetId:'p3'}]);
 await E(`manualDraft={challengerId:"p5",targetId:"p4"}; addManualPairToList()`);
 eq('a player may only be in one manual pairing', await E(`manualPairList.length`), 1);
 eq('manualPairing: challenger and target, no colours yet', await E(`(function(){var m=manualPairing("p5","p3");return [m.targetId,m.challengerId,m.targetRank,m.challengerRank,m.source];})()`), ['p3','p5',3,5,'manual']);
 ok('Manual Pairings section renders', (await E(`manualPairingsSection(challengeState()).textContent`)).indexOf('Manual Pairings')>=0);
 /* forfeit re-pairing */
 await setup({ladder:mkLadder({round:3}),pairings:[{round:3,pairs:[{blackId:'p3',whiteId:'p5',blackName:'P3',whiteName:'P5',blackRank:3,whiteRank:5,result:'1F-0F',link:''},{blackId:'p1',whiteId:'p2',blackName:'P1',whiteName:'P2',result:'1-0',link:'x'}],byes:['p8']}]});
 eq('eligible players: only those with no game and not on a bye', await E(`playersEligibleForNewPairing(pairingsDocs[0]).map(function(e){return e.id;})`), ['p4','p6','p7']);
 await E(`window.__w=[]; setEligibleForNewPairing(0,"black",true)`); await p.waitForTimeout(150);
 eq('marking a forfeit player eligible saves blackEligible', (await E(`window.__w`)).map(w=>[w[1],w[2].pairs[0].blackEligible]), [['pairings/round-3',true]]);
 await E(`pairingsDocs[0].pairs[0].blackEligible=true`);
 eq('that player is now eligible too', await E(`playersEligibleForNewPairing(pairingsDocs[0]).map(function(e){return e.id;})`), ['p4','p6','p7','p3']);
 await E(`window.__w=[]; newPairingPick={x:"p3",y:"p7"}; addNewPairing(pairingsDocs[0])`); await p.waitForTimeout(150);
 eq('addNewPairing writes a repair game with the higher rank challenged', (await E(`window.__w`)).map(w=>{const g=w[2].pairs[2];return [g.blackId,g.whiteId,g.source,w[2].nextLadder];}), [['p3','p7','repairing',null]]);
 eq('addNewPairing refuses an ineligible player', await (async()=>{await E(`window.__w=[]; newPairingPick={x:"p3",y:"p1"}; addNewPairing(pairingsDocs[0])`); await p.waitForTimeout(150); return E(`window.__w.length`);})(), 0);
 ok('Manual Re-pairing section renders when someone is eligible', (await E(`manualRepairingSection(pairingsDocs[0]).textContent`)).indexOf('Manual Re-pairing')>=0);
ok('Moderator Tools subtabs list every section, in order', JSON.stringify(await E(`moderatorSubtabList().map(function(x){return x[0]})`))==='["current-round","players","inactive","pairings","cards","past-rounds","workbook","export"]'||JSON.stringify(await E(`moderatorSubtabList().map(function(x){return x[0]})`))==='["current-round","players","inactive","pairings","cards","past-rounds","workbook","export","moderators"]');
 ok('Moderator Tools subtab titles keep the old section names', (await E(`moderatorSubtabList().map(function(x){return x[1]}).join("|")`)).indexOf('Add/Remove a Player|Inactive Players|Run Pairings|Yellow and Red Cards|Past Rounds|Starting Workbook|Export/Restore')>=0);
 ok('hash readers: stats links', await E(`(function(){var o=[];["#stats","#stats-podium","#stats-jump","#nope"].forEach(function(x){var t=statsTargetFromHash(x);o.push(t?t.tab+":"+t.sub:"null")});return o.join(",")==="stats:null,stats:podium,stats:jump,null"})()`));
 ok('hash readers: moderator links (artifact uses tools- prefix)', await E(`(function(){var a=moderatorTargetFromHash("#tools-pairings"),b=moderatorTargetFromHash("#pairings"),c=moderatorTargetFromHash("#tools-nope");return PAGE==="all"?(a&&a.sub==="pairings"&&!b&&!c):(!a&&b&&b.sub==="pairings"&&!c)})()`));
 ok('subtabControl draws a row of links', await E(`(function(){var l=[["a","A"],["b","B"]];var r=subtabControl("x",l,"b",function(k){return "#"+k},"X");return r.querySelectorAll("a[role=tab]").length===2&&r.querySelector("[aria-selected=true]").textContent==="B"})()`));
ok('Crosstable counts wins between ladder players and lists their games', await E(`(function(){
   var sl=ladder,sp=pairingsDocs,sc=crosstablePair;
   ladder={round:4,challengeReach:3,players:[{id:"a",name:"A"},{id:"b",name:"B"},{id:"c",name:"C"}]};
   pairingsDocs=[{id:"round-1",round:1,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"1-0",link:"https://lichess.org/x"},{whiteId:"c",blackId:"a",whiteName:"C",blackName:"A",result:"0.5-0.5"}]},
     {id:"round-2",round:2,pairs:[{whiteId:"b",blackId:"a",whiteName:"B",blackName:"A",result:"1F-0F"},{whiteId:"z",blackId:"a",whiteName:"Z",blackName:"A",result:"1-0"}]}];
   var d=crosstableTotals(), g=gamesBetween("a","b");
   crosstablePair=["a","b"]; var v=crosstableView(); var cells=v.querySelectorAll("button.xcell").length, list=v.querySelectorAll(".crosstable-games .xgames tr").length, link=v.querySelectorAll(".crosstable-games a[href^='https://lichess']").length;
   ladder=sl;pairingsDocs=sp;crosstablePair=sc;
   return d.points.a.b===1&&d.points.b.a===1&&d.points.a.c===0.5&&d.points.c.a===0.5&&d.played.a.c===1&&!d.played.a.z&&g.length===2&&cells===7&&list===2&&link===1;})()`));
ok('Crosstable leaves out the current round and lists games behind a Total, with highlights', await E(`(function(){
   var sl=ladder,sp=pairingsDocs,sc=crosstablePair;
   ladder={round:3,challengeReach:3,players:[{id:"a",name:"A"},{id:"b",name:"B"},{id:"c",name:"C"}]};
   pairingsDocs=[{id:"round-1",round:1,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"1-0"},{whiteId:"c",blackId:"a",whiteName:"C",blackName:"A",result:"0.5-0.5",link:"https://lichess.org/d"}]},
     {id:"round-2",round:2,pairs:[{whiteId:"a",blackId:"c",whiteName:"A",blackName:"C",result:"1F-0F"},{whiteId:"b",blackId:"a",whiteName:"B",blackName:"A",result:"1-0"}]},
     {id:"round-3",round:3,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"1-0"}]}];
   var d=crosstableTotals(); crosstablePair=["a","total"]; var v=crosstableView();
   var lis=v.querySelectorAll(".xgames tr"), cls=[].map.call(lis,function(l){return l.className}).join("|");
   ladder=sl;pairingsDocs=sp;crosstablePair=sc;
   return d.points.a.b===1&&d.played.a.b===2&&lis.length===4&&cls==="xg-win|xg-draw|xg-forfeit|"&&/Games that added/.test(v.textContent);})()`));
 ok('A game in the current round links to Current Pairings; other rounds to Past Rounds', await E(`(function(){var sl=ladder;ladder={round:4,challengeReach:3,players:[]};var c=roundLink(4),o=roundLink(2);ladder=sl;return !/round-/.test(c.getAttribute("href"))&&/round-2/.test(o.getAttribute("href"));})()`));
ok('longestPodiumStreaks finds the longest run at each place, ties included', await E(`(function(){
   var rows=[{id:"a",name:"A",roundsOnPodium:{1:[2,3,4,7],2:[],3:[5]}},{id:"b",name:"B",roundsOnPodium:{1:[5,6],2:[2,3,4],3:[]}},{id:"c",name:"C",roundsOnPodium:{1:[],2:[5,6,7],3:[]}}];
   var s=longestPodiumStreaks(rows);
   return s[0].length===3&&s[0].runs.length===1&&s[0].runs[0].id==="a"&&s[0].runs[0].rounds.join()==="2,3,4"&&s[1].length===3&&s[1].runs.length===2&&s[2].length===1&&s[2].runs[0].rounds.join()==="5"&&s[3].place==="any"&&s[3].length===5&&s[3].runs[0].id==="b"&&s[3].runs[0].rounds.join()==="2,3,4,5,6"&&s[0].runnersUpLength===2&&s[0].runnersUp.length===1&&s[0].runnersUp[0].id==="b"&&s[2].runnersUp.length===0;})()`));
 ok('Podium Stats shows Longest Streaks near the top', await E(`(function(){var t=podiumStatsView().textContent;return /Longest Streaks/.test(t)&&/At #1/.test(t)&&/At #3/.test(t)&&/Any Podium Rank/.test(t)&&/rounds? \\d/.test(t)})()`));
ok('Include Former Players toggle hides off-ladder players on the stats tabs but never changes the Crosstable', await E(`(function(){
   var sl=ladder,sp=pairingsDocs,sf=includeFormerPlayers;
   ladder={round:4,challengeReach:3,players:[{id:"a",name:"Avery"},{id:"c",name:"Cy"}]};
   pairingsDocs=[{id:"round-1",round:1,pairs:[{whiteId:"a",blackId:"b",whiteName:"Avery",blackName:"Bo",result:"1-0"}]}];
   includeFormerPlayers=true; var on=recordsView().querySelectorAll(".stat-list > details").length;
   includeFormerPlayers=false; var off=recordsView().querySelectorAll(".stat-list > details").length, cross=crosstableView().textContent;
   includeFormerPlayers=true; var crossOn=crosstableView().textContent;
   subtabNow.stats="wdl-records"; var t1=statsTabView()[0].querySelectorAll("input[type=checkbox]").length; subtabNow.stats="crosstable"; var t2=statsTabView()[0].querySelectorAll("input[type=checkbox]").length, dis=statsTabView()[0].querySelector("input").disabled; delete subtabNow.stats;
   ladder=sl;pairingsDocs=sp;includeFormerPlayers=sf;
   return on===2&&off===1&&!/Bo/.test(cross)&&!/Bo/.test(crossOn)&&t1===1&&t2===1&&dis;})()`));
ok('Profile record shows the Current Win Streak next to Rounds played', await E(`(function(){
   var games=[{round:1,res:"W",white:true},{round:2,res:"L",white:true},{round:3,res:"W",white:false},{round:4,res:"W",white:true}];
   var sm=profileRecordSummary(games), t=profileRecordSection("a",true,games,sm,1).textContent;
   return sm.currentStreak===2&&/Current win streak2 games/.test(t.replace(/\\s+/g,""))||/Current win streak/.test(t)&&/2 games/.test(t);})()`));
ok('Profile Games: "Show games against" filters to one opponent and shows W-D-L tiles only then', await E(`(function(){
   var sf=opponentFilter,st=opponentFilterText;
   var games=[{round:1,res:"W",white:true,opp:"b",oppName:"Bo"},{round:2,res:"L",white:false,opp:"b",oppName:"Bo"},{round:3,res:"D",white:true,opp:"c",oppName:"Cy"}];
   opponentFilter=null; var all=profileGamesSection(games,"a");
   opponentFilter={forId:"a",id:"b",name:"Bo"}; opponentFilterText="Bo"; var one=profileGamesSection(games,"a");
   opponentFilter={forId:"z",id:"b",name:"Bo"}; var other=profileGamesSection(games,"a");
   opponentFilter=sf; opponentFilterText=st;
   return all.querySelectorAll(".game-row").length===3&&!all.querySelector(".tiles")&&all.querySelector("#opp-filter")&&one.querySelectorAll(".game-row").length===2&&one.querySelectorAll(".tile").length===3&&/1-0-1/.test(one.textContent)&&!/Cy/.test(one.querySelector(".gamelist").textContent)&&/Clear/.test(one.textContent)&&other.querySelectorAll(".game-row").length===3;})()`));
 ok('Records lists players with finished games and their streaks', await E(`(function(){
   var sl=ladder,sp=pairingsDocs;
   ladder={round:4,challengeReach:3,players:[{id:"a",name:"A"},{id:"b",name:"B"}]};
   pairingsDocs=[{id:"round-1",round:1,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"1-0"}]},{id:"round-2",round:2,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"1-0"}]},{id:"round-3",round:3,pairs:[{whiteId:"b",blackId:"a",whiteName:"B",blackName:"A",result:"1-0"}]}];
   var r=playerRecords(), v=recordsView().textContent; ladder=sl;pairingsDocs=sp;
   return r[0].id==="a"&&r[0].summary.total.w===2&&r[0].summary.currentStreak===0&&r[0].summary.bestStreak===2&&r[1].summary.total.w===1&&/Longest win streak: 2 games \\(rounds 1-2\\)/.test(v)&&/Longest Win Streak/.test(v)&&!/ \\/ /.test(v)&&r[0].summary.bestStreakRuns.length===1&&r[0].summary.bestStreakRuns[0].join()==="1,2";})()`));
 ok('Round Stats: drop-down of all rounds and one round, with a link to the games', await E(`(function(){
   var sp=pairingsDocs,sk=statsRoundPick;
   pairingsDocs=[{id:"round-1",round:1,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"1-0"}]},{id:"round-2",round:2,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"0-1"}]}];
   statsRoundPick=null; var all=roundStatsTabView(); statsRoundPick=2; var one=roundStatsTabView();
   var o=all.querySelectorAll("option").length, sel=one.querySelector("select").value, lk=/View Round 2 games in Past Rounds/.test(one.textContent), rs=/Results/.test(one.textContent), recs=/Most pairings/.test(all.textContent);
   pairingsDocs=sp; statsRoundPick=sk; return o===3&&sel==="2"&&lk&&rs&&recs&&all.querySelector("select").value==="all";})()`));
 ok('hash readers: all the Stats links', await E(`(function(){var o=[];["#stats-crosstable","#stats-wdl-records","#stats-rounds","#stats-round-3","#jump"].forEach(function(x){var t=statsTargetFromHash(x);o.push(t?t.sub:"null")});statsRoundPick=null;var t=statsTargetFromHash("#stats-round-3");t.apply();var ok=statsRoundPick===3;statsRoundPick=null;return o.join(",")==="crosstable,wdl-records,rounds,rounds,null"&&ok})()`));
ok('Round Stats and Past Rounds leave out the current round until the next one starts', await E(`(function(){var sl=ladder,sp=pairingsDocs;
   ladder={round:2,challengeReach:3,players:[{id:"a",name:"A"},{id:"b",name:"B"}]};
   pairingsDocs=[{id:"round-1",round:1,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"1-0"}]},{id:"round-2",round:2,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:""}]}];
   var before=pastRoundSummaries().map(function(i){return i.round}).join(), pr=pastRoundsView().querySelectorAll(".pairing-list").length;
   ladder.round=3; var after=pastRoundSummaries().map(function(i){return i.round}).join();
   ladder=sl;pairingsDocs=sp; return before==="1"&&pr===1&&after==="2,1";})()`));
 ok('Crosstable game list: forfeits show the result without a link, draws keep their link', await E(`(function(){
   var f=crosstableGameLine({round:1,whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",kind:"win",forfeit:true,result:"1F-0F",link:"https://lichess.org/f"});
   var d=crosstableGameLine({round:2,whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",kind:"draw",forfeit:false,result:"0.5-0.5",link:"https://lichess.org/d"});
   return !f.querySelector("a[href^='https://lichess']")&&/1F-0F/.test(f.textContent)&&!!d.querySelector("a[href^='https://lichess']");})()`));
ok('Past Rounds: a drop-down picks the round, newest first by default, and #round-N or openRound choose one', await E(`(function(){var sp=pairingsDocs,sl=ladder,sk=pastRoundPick;
   ladder={round:4,challengeReach:3,players:[]};
   var mk=function(r){return {id:"round-"+r,round:r,pairs:[{whiteId:"a"+r,blackId:"b"+r,whiteName:"W"+r,blackName:"B"+r,result:"1-0"}]};};
   pairingsDocs=[mk(1),mk(2),mk(3)]; pastRoundPick=null;
   var v=pastRoundsView(), opts=[].map.call(v.querySelectorAll("option"),function(o){return o.value}).join(), shown=/W3/.test(v.textContent)&&!/W2/.test(v.textContent);
   pastRoundPick=1; var v1=pastRoundsView(); var one=/W1/.test(v1.textContent)&&v1.querySelector("select").value==="1";
   pairingsDocs=sp;ladder=sl;pastRoundPick=sk; return opts==="3,2,1"&&shown&&one;})()`));
 ok('Past Rounds links to the round stats instead of holding them', await E(`(function(){var sp=pairingsDocs;pairingsDocs=[{id:"round-1",round:1,pairs:[{whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",result:"1-0"}]}];var t=pastRoundsView().textContent;var n=pastRoundsView().querySelectorAll(".stats-details,.round-stats").length;pairingsDocs=sp;return /Round 1 Stats/.test(t)&&n===0})()`));
 ok('Stats tab opens on Podium Stats and switches to Biggest Jump', await E(`(function(){delete subtabNow.stats;var a=statsTabView(),b=(subtabNow.stats="jump",statsTabView());delete subtabNow.stats;return /Podium Stats/.test(a[1].textContent)&&/Biggest Jump/.test(b[1].textContent)&&a[0].querySelectorAll("a").length===5})()`));
ok('Moderator Tools: the subtabs are their own block; Current Round is three blocks, other sections one', await E(`(function(){
   subtabNow.org="current-round"; var a=moderatorToolsView(challengeState()); subtabNow.org="cards"; var b=moderatorToolsView(challengeState()); delete subtabNow.org;
   var t=a.slice(1).map(function(x){return x.querySelector("h2").textContent}).join("|");
   return a.length===4&&b.length===2&&a[0].querySelector(".subtabs")&&!b[1].querySelector(".subtabs")&&t==="Round "+round()+"|Pairings and Results|Challenge and Scheduling Deadlines";})()`));
 ok('Moderator Tools shows only the chosen section', await E(`(function(){subtabNow.org="cards";var t=moderatorToolsView(challengeState()).map(function(x){return x.textContent}).join(" ");subtabNow.org="export";var u=moderatorToolsView(challengeState()).map(function(x){return x.textContent}).join(" ");delete subtabNow.org;return /Yellow and Red Cards/.test(t)&&!/Backup/.test(t.replace(/Export\\/Restore/,""))&&/Export\\/Restore/.test(u)})()`));

 await setup({ladder:mkLadder({round:5}),pairings:roundsWith(4)});
 ok('Inactive Players section includes the form', (await E(`inactiveSection(challengeState()).textContent`)).indexOf('Add Inactivity Record')>=0);

 /* ---- player actions: choices, byes, immunity, cutoff ---- */
 const fakeDb=`window.__msgs=[]; window.__n=0; toast=function(t,e){window.__msgs.push((e?"ERR: ":"")+t);};
   db={ collection:function(c){return {add:function(d){var id="n"+(++window.__n); if(c==="challenges") challenges.push(Object.assign({id:id},d)); else byesAndRevocations.push(Object.assign({id:id},d)); return Promise.resolve();}};},
        doc:function(p){var parts=p.split("/");return {delete:function(){if(parts[0]==="challenges") challenges=challenges.filter(function(x){return x.id!==parts[1];}); else byesAndRevocations=byesAndRevocations.filter(function(x){return x.id!==parts[1];}); return Promise.resolve();},
          update:function(u){var x=challenges.find(function(y){return y.id===parts[1];}); if(x) Object.assign(x,u); return Promise.resolve();}};} };
   if (typeof syncMe==="function") syncMe=function(){};
   canWrite=true; viewingAsModerator=false;`;
 const order=()=>E(`choicesOf("p5",challengeState()).map(function(c){return c.targetId+":"+c.preference;})`);
 await setup({ladder:mkLadder()}); await E(fakeDb); await E(`playingAsId="p5"`);
 await E(`setChoice("p3",1)`); await p.waitForTimeout(120);
 eq('setChoice: first choice added', await order(), ['p3:1']);
 await E(`setChoice("p4",1)`); await p.waitForTimeout(120);
 eq('setChoice: new 1st choice pushes the old one to 2nd', await order(), ['p4:1','p3:2']);
 await E(`setChoice("p3",1)`); await p.waitForTimeout(120);
 eq('setChoice: moving a choice reorders', await order(), ['p3:1','p4:2']);
 await E(`setChoice("p3",0)`); await p.waitForTimeout(120);
 eq('setChoice: removing renumbers the rest', await order(), ['p4:1']);
 await E(`window.__msgs=[]; setChoice("p1",1)`); await p.waitForTimeout(120);
 ok('setChoice: out-of-reach target refused', (await E(`window.__msgs`)).some(m=>/ERR: .*can't be challenged right now. Out of reach\./.test(m)));
 await E(`clearMyChallenges()`); await p.waitForTimeout(120);
 eq('clearMyChallenges empties the list', await order(), []);
 eq('availableTargets: everyone within reach, top down', await E(`availableTargets(players()[indexOf("p5")],challengeState()).map(function(t){return t.id;})`), ['p2','p3','p4']);
 await E(`challengeAllAvailable(true)`); await p.waitForTimeout(200);
 eq('challengeAllAvailable top down: highest ranked is first choice', await order(), ['p2:1','p3:2','p4:3']);
 await E(`challengeAllAvailable(false)`); await p.waitForTimeout(200);
 eq('challengeAllAvailable bottom up: closest above is first choice, existing challenges reordered', await order(), ['p4:1','p3:2','p2:3']);
 eq('challenge-all box: two buttons', await E(`[].map.call(challengeAllAction(players()[indexOf("p5")],challengeState()).querySelectorAll("button"),function(b){return b.textContent;})`), ['Highest down','Lowest up']);
 await E(`ask("challengeall-top")`); ok('challenge-all box: confirmation names the count and direction', /Challenge all 3 available players, starting from the highest ranked/.test(await E(`challengeAllAction(players()[indexOf("p5")],challengeState()).textContent`))); await E(`ask(null)`);
 await E(`clearMyChallenges()`); await p.waitForTimeout(120);
 await E(`requestBye()`); await p.waitForTimeout(120);
 eq('requestBye saves one bye request for this round', await E(`byesAndRevocations.filter(function(m){return m.type==="bye"&&m.playerId==="p5"&&m.round===round();}).length`), 1);
 await E(`window.__msgs=[]; requestBye()`); await p.waitForTimeout(120);
 ok('a second bye request is refused', (await E(`window.__msgs`)).some(m=>/already requested a bye/.test(m)));
 await E(`window.__msgs=[]; setChoice("p3",1)`); await p.waitForTimeout(120);
 ok('no challenges while on a bye', (await E(`window.__msgs`)).some(m=>/You requested a bye this round/.test(m)));
 await E(`cancelByeRequest()`); await p.waitForTimeout(120);
 eq('cancelByeRequest removes the request', await E(`byesAndRevocations.filter(function(m){return m.type==="bye";}).length`), 0);
 /* immunity */
 await setup({ladder:mkLadder({round:3}),pairings:[{round:2,pairs:[{blackId:'p3',whiteId:'p5',result:'1-0'}]}]}); await E(fakeDb);
 eq('earned immunity: the challenged player is immune', await E(`isImmune(players()[indexOf("p3")],challengeState())`), true);
 eq('earned immunity: the challenger is not', await E(`isImmune(players()[indexOf("p5")],challengeState())`), false);
 await E(`playingAsId="p3"; revokeImmunity()`); await p.waitForTimeout(120);
 eq('revokeImmunity: not immune afterwards', await E(`isImmune(players()[indexOf("p3")],challengeState())`), false);
 await E(`restoreImmunity()`); await p.waitForTimeout(120);
 eq('restoreImmunity: immune again', await E(`isImmune(players()[indexOf("p3")],challengeState())`), true);
 /* cutoff */
 await setup({ladder:mkLadder({cutoff:Date.now()-60000})}); await E(fakeDb); await E(`playingAsId="p5"`);
 eq('after the cutoff players are locked out', await E(`[challengesLocked(), canChangeChallenges()]`), [true,false]);
 await E(`window.__msgs=[]; setChoice("p3",1); requestBye(); revokeImmunity()`); await p.waitForTimeout(150);
 eq('after the cutoff nothing is saved', await E(`challenges.length+byesAndRevocations.length`), 0);
 eq('after the cutoff a moderator can still change things', await E(`viewingAsModerator=true; [challengesLocked(), canChangeChallenges()]`), [false,true]);
 const mvRows=await E(`(function(){var d=pairingsDocs[0];var li=[].slice.call(currentLadderList(d).querySelectorAll(".move-list li"));return li.map(function(x){var m=x.querySelector(".mv");return m.className.replace(/ +/g," ")+"|"+m.querySelectorAll("svg").length;});})()`);
 ok('The Ladder shows an arrow marker on every row', mvRows.length>0 && mvRows.every(x=>/^mv /.test(x)));
 ok('The Ladder has a collapsible arrows key', await E(`(function(){var k=currentLadderList(pairingsDocs[0]).querySelector("details.legend-box");return !!k&&/What the Arrows Mean/.test(k.firstChild.textContent)&&!k.open;})()`));
 eq('arrowCount: reach 5 gives 1, 1, 2, 2, 2, 3 arrows', await E(`(function(){ladder.challengeReach=5;return [1,2,3,4,5,6,9].map(arrowCount);})()`), [1,1,2,2,2,3,3]);
 eq('arrowCount: reach 3 gives 1, 2, 2, 3 arrows', await E(`(function(){ladder.challengeReach=3;var r=[1,2,3,4].map(arrowCount);ladder.challengeReach=5;return r;})()`), [1,2,2,3]);
 eq('arrowCount: reach 10 gives 1 up to 4, 2 up to 10, 3 beyond', await E(`(function(){ladder.challengeReach=10;var r=[4,5,10,11].map(arrowCount);ladder.challengeReach=5;return r;})()`), [1,2,2,3]);

 await E(`viewingAsModerator=false`);

 /* ---- player card and ladder list ---- */
 await setup({ladder:mkLadder({round:3}),pairings:[{round:2,start:{p1:1,p2:2,p3:4,p4:3,p5:5,p6:6,p7:7},pairs:[{blackId:'p3',whiteId:'p5',result:'1-0'}]}]}); await E(fakeDb);
 const chipTxt=(i,id)=>E(`(function(){var c=rankChangeChip(players()[${i}],${i});return c?c.textContent:null;})()`);
 eq('rankChangeChip: up shows the number of places', await chipTxt(2,'p3'), '1');
 eq('rankChangeChip: down shows the number of places', await chipTxt(3,'p4'), '1');
 eq('rankChangeChip: same shows no number', await chipTxt(0,'p1'), '');
 const chipCls=(i)=>E(`(function(){var c=rankChangeChip(players()[${i}],${i});var m=c.querySelector(".mv");return c.className+"|"+m.className.replace(/ +/g," ")+"|"+m.querySelectorAll("svg").length+"|"+m.getAttribute("title");})()`);
 eq('rankChangeChip: a player moved by their own game gets a solid arrow', await chipCls(2), 'delta up|mv up mv-small|1|Up 1 since last round');
 eq('rankChangeChip: a player pushed by other games gets a hollow arrow', await chipCls(3), 'delta down|mv down other mv-small|1|Down 1 since last round, pushed by other games');
 eq('rankChangeChip: no change shows a dash', await chipCls(0), 'delta same|mv none mv-small|1|No change since last round');
 eq('rankChangeChip: new', await chipTxt(7,'p8'), 'New');
 await setup({ladder:mkLadder()}); await E(fakeDb);
 eq('rankChangeChip: none before a round is recorded', await chipTxt(2,'p3'), null);
 const rowTxt=(pid,me)=>E(`(function(){playingAsId=${JSON.stringify(me)};var ps=players();var mi=indexOf(playingAsId);var m=mi>=0?ps[mi]:null;var i=indexOf("${pid}");var li=ladderRow(ps[i],i,m,mi,challengeState());return {cls:li.className,txt:li.textContent,sel:!!li.querySelector("select")};})()`);
 let rw=await rowTxt('p3','p5'); ok('ladderRow: player in reach gets a choice menu', rw.sel && /reach/.test(rw.cls));
 rw=await rowTxt('p1','p5'); ok('ladderRow: player out of reach has no menu', !rw.sel && !/reach/.test(rw.cls));
 await E(`challenges=[{id:"x1",challengerId:"p5",targetId:"p3",at:1,preference:2},{id:"x2",challengerId:"p5",targetId:"p4",at:2,preference:1},{id:"x3",challengerId:"p5",targetId:"gone",at:3,preference:3}]; byesAndRevocations=[]`);
 const chl=await E(`(function(){var d=challengeState(),ps=players(),f=function(id){var e=challengedLine(ps[indexOf(id)],d);return e?e.textContent:null;};var t3=ps[indexOf("p3")].name,t4=ps[indexOf("p4")].name;return {p5:f("p5"),none:f("p1"),want:"Challenged: 1. "+t4+", 2. "+t3,row:ladderRow(ps[indexOf("p5")],indexOf("p5"),null,-1,d).textContent.indexOf("Challenged:")>=0,rowNone:ladderRow(ps[0],0,null,-1,d).textContent.indexOf("Challenged:")<0};})()`);
 eq('challengedLine lists each challenge in the order the player ranked them (unknown players left out)', chl.p5, chl.want); ok('challengedLine is empty for a player with no challenges', chl.none===null);
 const you=await E(`(function(){playingAsId="p3";var d=challengeState(),ps=players(),e=challengedLine(ps[indexOf("p5")],d);var a=[].slice.call(e.querySelectorAll("a"));return {ringed:a.filter(function(x){return x.classList.contains("challenged-you");}).map(function(x){return x.textContent;}),total:a.length,muted:e.classList.contains("muted")};})()`);
 eq('challengedLine rings only the playing-as player\'s own name', you.ringed, [await E(`players()[indexOf("p3")].name`)]); ok('challengedLine is all in the muted colour', you.muted && you.total===2);
 ok('ladderRow shows the Challenged line only for players who have challenged', chl.row && chl.rowNone);
 rw=await rowTxt('p5','p5'); ok('ladderRow: your own row is marked You', /me/.test(rw.cls) && /You/.test(rw.txt));
 await E(`challenges=[]; byesAndRevocations=[{id:"m1",type:"bye",playerId:"p5",round:round(),at:1}]`);
 rw=await rowTxt('p3','p5'); ok('ladderRow: a bye shows the reason, not a menu', !rw.sel && /requested a bye/.test(rw.txt));
 await E(`byesAndRevocations=[]`);
 const card=(me)=>E(`(function(){var ps=players();var mi=indexOf("${me}");return myCard(ps[mi],mi,challengeState()).textContent;})()`);
 const none=(me)=>E(`(function(){var ps=players();var mi=indexOf("${me}");return noChallengesMessage(ps[mi],mi,challengeState());})()`);
 ok('myCard: no longer states the reach range', !/You can challenge/.test(await card('p5')) && !/anyone above you/.test(await card('p8')));
 ok('noChallengesMessage: null when a challenge is open', (await none('p5'))===null);
 ok('noChallengesMessage: top player', /at the top of the ladder, so there is nobody to challenge/.test(await none('p1')));
 await setup({ladder:mkLadder({round:3}),pairings:[{round:2,start:{p1:1,p2:2,p3:3,p4:4,p5:5,p6:6,p7:7},pairs:[]}]}); await E(fakeDb);
 ok('noChallengesMessage: new player can challenge, so no note', (await none('p8'))===null);
 await E(`byesAndRevocations=[{id:"m2",type:"bye",playerId:"p5",round:round(),at:1}]`); ok('noChallengesMessage: on a bye', /requested a bye this round/.test(await none('p5'))); await E(`byesAndRevocations=[]`);
 ok('ladderList: The Ladder header sits in the list block, with the note under it', await E(`(function(){var op=playingAsId;playingAsId="p1";var el=ladderList(challengeState());var panel=el.querySelector(".panel");return panel.firstChild.tagName==="H2"&&/The Ladder/.test(panel.firstChild.textContent)&&/nobody to challenge/.test(panel.children[1].textContent)&&!!panel.querySelector("ol.ladder")&&(playingAsId=op,true)})()`));
 await setup({ladder:mkLadder(),challenges:[ch('p5','p3',1),ch('p5','p4',2)]}); await E(fakeDb);
 ok('myChoicesLine shows the choices', /Your choices: 1\. .*2\. /.test(await E(`myChoicesLine(players()[indexOf("p5")],challengeState()).textContent`)));
 await setup({ladder:mkLadder()}); await E(fakeDb);
 eq('myChoicesLine is null with no choices', await E(`myChoicesLine(players()[indexOf("p5")],challengeState())`), null);
 ok('byeAction offers a bye request', /Request a bye/.test(await E(`byeAction(false).textContent`)));
 ok('byeAction offers cancelling', /Cancel request/.test(await E(`byeAction(true).textContent`)));
 eq('immunityAction: nothing when not immune', await E(`immunityAction(false,false)`), null);
 ok('immunityAction: waive when immune', /Waive immunity/.test(await E(`immunityAction(true,false).textContent`)));
 ok('immunityAction: restore after waiving', /Restore immunity/.test(await E(`immunityAction(false,true).textContent`)));
 ok('ladderList renders the rules and every player', await E(`(function(){playingAsId=null;var t=ladderList(challengeState()).textContent;return t.indexOf("Challenge anyone up to 3 spots")>=0 && t.indexOf("P8")>=0;})()`));

 /* ---- cards and players ---- */
 const fakeDb2=`window.__msgs=[]; window.__n=0; window.__failCards=false; toast=function(t,e){window.__msgs.push((e?"ERR: ":"")+t);};
   db={ collection:function(c){return {add:function(d){var id="n"+(++window.__n); var o=Object.assign({id:id},d); if(c==="cards") cardDocs.push(o); else if(c==="challenges") challenges.push(o); else byesAndRevocations.push(o); return Promise.resolve();}};},
        doc:function(p){var parts=p.split("/");return {
          delete:function(){ if(parts[0]==="cards"){ if(window.__failCards) return Promise.reject(new Error("nope")); cardDocs=cardDocs.filter(function(x){return x.id!==parts[1];}); } else if(parts[0]==="challenges") challenges=challenges.filter(function(x){return x.id!==parts[1];}); return Promise.resolve(); },
          update:function(u){ if(p==="ladder/current") Object.assign(ladder,u); return Promise.resolve(); },
          set:function(d){ return Promise.resolve(); } };} };
   canWrite=true; viewingAsModerator=true; cardDraft={playerId:"",type:"yellow",round:"",note:""};
   if (typeof syncMe==="function") syncMe=function(){};
   if (typeof verifyLichess==="function") verifyLichess=function(n){var o={};n.forEach(function(x){o[x.toLowerCase()]=x;});return Promise.resolve(o);};`;
 const cardSetup=async(round,cards,ex)=>{ await setup(Object.assign({ladder:mkLadder(Object.assign({round:round},ex||{}))},{})); await E(fakeDb2); await E(`cardDocs=${JSON.stringify(cards||[])}`); };
 await cardSetup(26,[]);
 eq('yellowCardRounds default', await E(`yellowCardRounds()`), 6);
 eq('yellowCardFallsOffRound default', await E(`yellowCardFallsOffRound({round:20})`), 27);
 eq('yellowCardIsDue: not yet in round 26', await E(`yellowCardIsDue({type:"yellow",round:20})`), false);
 eq('yellowCardIsDue: due for round 27', await E(`yellowCardIsDue({type:"yellow",round:20},27)`), true);
 eq('yellowCardIsDue: red cards never expire', await E(`yellowCardIsDue({type:"red",round:1},99)`), false);
 await cardSetup(26,[],{yellowCardRounds:3});
 eq('yellowCardRounds from the saved setting', await E(`[yellowCardRounds(), yellowCardFallsOffRound({round:20})]`), [3,24]);
 await cardSetup(26,[]);
 await E(`yellowCardRoundsDraft="4"; saveYellowCardRounds()`); await p.waitForTimeout(120);
 eq('saveYellowCardRounds saves the length', await E(`ladder.yellowCardRounds`), 4);
 await E(`window.__msgs=[]; yellowCardRoundsDraft="0"; saveYellowCardRounds()`); await p.waitForTimeout(80);
 ok('saveYellowCardRounds refuses 0', (await E(`window.__msgs`)).some(m=>/ERR: Enter a whole number/.test(m)) && (await E(`ladder.yellowCardRounds`))===4);
 eq('settingsKeptOnImport carries the length', await E(`settingsKeptOnImport()`), {yellowCardRounds:4});
 await E(`Object.assign(ladder,{cutoff:111,contactBy:222,finishBy:333,roundStartedAt:444,challengeReach:9})`);
 eq('settingsKeptOnImport carries the cutoff and deadlines', await E(`settingsKeptOnImport()`), {yellowCardRounds:4,cutoff:111,contactBy:222,finishBy:333,roundStartedAt:444});
 eq('settingsKeptOnImport is empty with no ladder', await E(`(function(){var l=ladder;ladder=null;var r=settingsKeptOnImport();ladder=l;return r;})()`), {});
 await cardSetup(26,[]);
 await E(`cardDraft.playerId="p2"; recordCard()`); await p.waitForTimeout(120);
 eq('recordCard defaults to the current round', await E(`cardDocs.map(function(k){return [k.playerId,k.type,k.round];})`), [['p2','yellow',26]]);
 await E(`window.__msgs=[]; cardDraft.playerId=""; recordCard()`); await p.waitForTimeout(80);
 ok('recordCard needs a player', (await E(`window.__msgs`)).some(m=>/ERR: Choose a player/.test(m)));
 /* warning and automatic removal */
 const cards=[{id:'k1',playerId:'p2',name:'P2',type:'yellow',round:20},{id:'k2',playerId:'p3',name:'P3',type:'yellow',round:24},{id:'k3',playerId:'p4',name:'P4',type:'red',round:1}];
 await cardSetup(26,cards);
 ok('expiringCardsWarning names the card due next round', /1 yellow card will be removed when round 27 starts|A yellow card will be removed when round 27 starts/.test(await E(`expiringCardsWarning().textContent`)) && /P2/.test(await E(`expiringCardsWarning().textContent`)) && !/P3|P4/.test(await E(`expiringCardsWarning().textContent`)));
 ok('expiringCardsNote mentions it in the Start Round box', /P2/.test(await E(`expiringCardsNote()`)));
 await cardSetup(25,cards);
 eq('no warning when nothing runs out next round', await E(`expiringCardsWarning()`), null);
 await cardSetup(26,cards);
 await E(`startNextRound()`); await p.waitForTimeout(400);
 eq('starting the round removes the card that ran out', await E(`cardDocs.map(function(k){return k.id;}).sort()`), ['k2','k3']);
 eq('the round advanced', await E(`ladder.round`), 27);
 ok('the message names the removed card', (await E(`window.__msgs`)).some(m=>/Round 27 started.*Yellow cards removed because they have run out: P2/.test(m)));
 await cardSetup(26,cards); await E(`window.__failCards=true; startNextRound()`); await p.waitForTimeout(400);
 ok('a failed card removal is reported by name', (await E(`window.__msgs`)).some(m=>/ERR: Round 27 has started.*Not removed: the yellow card for P2/.test(m)));
 await cardSetup(26,cards); await E(`removeCard(cardDocs[0])`); await p.waitForTimeout(120);
 eq('a moderator can remove a card by hand', await E(`cardDocs.length`), 2);
 /* players */
 await cardSetup(3,[{id:'r1',playerId:'zed-smith',name:'Zed Smith',type:'red',round:2,note:'abuse'}]);
 await E(`newPlayerUsername="Zed Smith"; addPlayer()`); await p.waitForTimeout(100);
 eq('a player with a red card asks for confirmation first', await E(`[confirmKey, players().length]`), ['addred',8]);
 await E(`addPlayer()`); await p.waitForTimeout(150);
 eq('confirming adds them at the bottom and removes the red card', await E(`[players()[8].id, cardDocs.length, confirmKey]`), ['zed-smith',0,null]);
 await E(`window.__msgs=[]; newPlayerUsername="Zed Smith"; addPlayer()`); await p.waitForTimeout(100);
 ok('adding the same player again is refused', (await E(`window.__msgs`)).some(m=>/ERR: Zed Smith is already on the ladder/.test(m)));
 await cardSetup(3,[{id:'k9',playerId:'p3',name:'P3',type:'yellow',round:2}]);
 await E(`challenges=[{id:"c1",challengerId:"p5",targetId:"p3"},{id:"c2",challengerId:"p6",targetId:"p7"}]; playerToRemoveId="p3"; removePlayer()`); await p.waitForTimeout(150);
 eq('removePlayer byesAndRevocations everyone up', await E(`players().map(function(q){return q.id;}).join(",")`), 'p1,p2,p4,p5,p6,p7,p8');
 eq('removePlayer clears only their challenges', await E(`challenges.map(function(c){return c.id;})`), ['c2']);
 eq('removePlayer keeps their cards', await E(`cardDocs.length`), 1);
 ok('cardsSection shows the length box and form', await E(`(function(){var t=cardsSection().textContent;return t.indexOf("Yellow card length")>=0&&t.indexOf("Record card")>=0&&t.indexOf("removed automatically")>=0;})()`));
 ok('addRemovePlayerSection renders both forms', await E(`(function(){var t=addRemovePlayerSection().textContent;return t.indexOf("Add to ladder")>=0&&t.indexOf("Remove from ladder")>=0;})()`));

 /* ---- profiles ---- */
 const pr1={round:1,start:{p1:1,p2:2,p3:3,p4:4,p5:5,p6:6,p7:7,zz:8},pairs:[{blackId:'p3',blackName:'P3',whiteId:'p5',whiteName:'P5',result:'1-0'},{blackId:'p1',blackName:'P1',whiteId:'p2',whiteName:'P2',result:'1F-0F'}]};
 const pr2={round:2,start:{p1:1,p2:2,p3:4,p4:3,p5:3,p6:6,p7:7},pairs:[{blackId:'p3',blackName:'P3',whiteId:'p6',whiteName:'P6',result:'1/2-1/2'},{blackId:'p4',blackName:'P4',whiteId:'p5',whiteName:'P5',result:'0-1'},{blackId:'p7',blackName:'P7',whiteId:'p8',whiteName:'P8',result:'0F-0F'}]};
 await setup({ladder:mkLadder({round:3}),pairings:[pr1,pr2]}); await E(fakeDb2);
 eq('gamesOfPlayer: the challenger is White and a win is W', await E(`gamesOfPlayer("p5").map(function(g){return [g.round,g.white,g.opp,g.res];})`), [[1,true,'p3','W'],[2,true,'p4','L']]);
 eq('gamesOfPlayer: the challenged player is Black and a loss is L', await E(`gamesOfPlayer("p3").map(function(g){return [g.round,g.white,g.res];})`), [[1,false,'L'],[2,false,'D']]);
 eq('gamesOfPlayer: forfeit win and no-fault forfeit', await E(`[gamesOfPlayer("p2")[0], gamesOfPlayer("p7")[0]].map(function(g){return [g.res,g.forfeit];})`), [['W',true],['N',true]]);
 eq('profileRecordSummary: record, streak and opponents', await E(`(function(){var s=profileRecordSummary(gamesOfPlayer("p5"));return [s.decided,s.total,s.asWhite,s.asBlack,s.bestStreak,s.mostPlayed.id,s.mostBeaten.id,s.roundsPlayed];})()`), [2,{w:1,d:0,l:1},{w:1,d:0,l:1},{w:0,d:0,l:0},1,'p4','p3',2]);
 eq('profileRecordSummary: draw and loss', await E(`(function(){var s=profileRecordSummary(gamesOfPlayer("p3"));return [s.total,s.asBlack,s.bestStreak,s.mostBeaten];})()`), [{w:0,d:1,l:1},{w:0,d:1,l:1},0,null]);
 eq('profileRecordSummary: forfeit losses are not rounds played', await E(`profileRecordSummary(gamesOfPlayer("p1")).roundsPlayed`), 0);
 eq('ranksAtRoundStart: saved rounds plus the current round', await E(`Object.keys(ranksAtRoundStart()).sort().join(",")`), '1,2,3');
 eq('ranksAtRoundStart: ranks come from each round', await E(`[ranksAtRoundStart()[1].p5, ranksAtRoundStart()[2].p5, ranksAtRoundStart()[3].p5]`), [5,3,5]);
 /* known players and names */
 await E(`cardDocs=[{id:"k1",playerId:"ghost",name:"Ghost Player",type:"red",round:1}]; knownNamesCache=null`);
 eq('knownPlayerName: ladder player', await E(`knownPlayerName("p5")`), 'P5');
 eq('knownPlayerName: a player known only from a card', await E(`knownPlayerName("ghost")`), 'Ghost Player');
 eq('knownPlayerName: a player known only from a round start shows the id', await E(`knownPlayerName("zz")`), 'zz');
 eq('knownPlayerName: never seen is null', await E(`knownPlayerName("nobody")`), null);
 ok('knownPlayers lists card-only and start-only players too', await E(`(function(){var ids=knownPlayers().map(function(x){return x.id;});return ids.indexOf("ghost")>=0&&ids.indexOf("zz")>=0&&ids.indexOf("p1")>=0;})()`));
 eq('knownPlayers is sorted by name', await E(`(function(){var n=knownPlayers().map(function(x){return x.name.toLowerCase();});return n.slice().sort().join()===n.join();})()`), true);
 await E(`cardDocs=[]`);
 eq('knownPlayerName follows the data when the lists are replaced', await E(`knownPlayerName("ghost")`), null);
 /* editing */
 await E(`viewingAsModerator=false; playingAsId="p5"`);
 eq('canEditProfile: your own only', await E(`[canEditProfile("p5"), canEditProfile("p3")]`), [true,false]);
 eq('canEditProfile: a moderator can edit any', await E(`viewingAsModerator=true; [canEditProfile("p3"), canEditProfile("p5")]`), [true,true]);
 await E(`viewingAsModerator=false; window.__saved=null; window.__msgs=[]; db.doc=function(p){return {set:function(d){window.__saved=[p,d];return Promise.resolve();}};}; profileId="p5"; profileDraft={availability:" evenings ",preferredTimeControl:"15+10"}; saveProfile()`); await p.waitForTimeout(120);
 eq('saveProfile saves your own profile, trimmed', await E(`[window.__saved[0], window.__saved[1].availability, window.__saved[1].preferredTimeControl]`), ['profiles/p5','evenings','15+10']);
 await E(`window.__saved=null; window.__msgs=[]; profileId="p3"; profileDraft={availability:"x",preferredTimeControl:"y"}; saveProfile()`); await p.waitForTimeout(120);
 ok('saveProfile refuses someone else\'s profile', !(await E(`window.__saved`)) && (await E(`window.__msgs`)).some(m=>/ERR: Only this player or a moderator/.test(m)));
 /* page sections */
 await E(`cardDocs=[{id:"k2",playerId:"p5",name:"P5",type:"yellow",round:1},{id:"k3",playerId:"p5",name:"P5",type:"red",round:2}]; profileDraft=null; profileId="p5"; ladder.yellowCardRounds=1`);
 ok('profileCardsSection marks a run-out yellow card Expired', await E(`(function(){var t=profileCardsSection("p5").textContent;return /Yellow card/.test(t)&&/Expired/.test(t)&&/Red card.*Does not expire/.test(t);})()`));
 ok('profileView shows all five boxes', await E(`(function(){var t=profileView(challengeState()).textContent;return ["Availability","Record","Ladder Rankings","Games","Cards"].every(function(x){return t.indexOf(x)>=0;});})()`));
 await E(`profileId="zz"; profileDraft=null`);
 ok('profileView for a withdrawn player says so', await E(`/Withdrawn/.test(profileView(challengeState()).textContent)`));
 ok('rankChart draws for a player with rank history', await E(`(function(){var pts=Object.keys(ranksAtRoundStart()).map(Number).map(function(R){return {round:R,rank:ranksAtRoundStart()[R].p5||0};}).filter(function(q){return q.rank;});return !!rankChart(pts).querySelector("polyline");})()`));

 /* ---- podium stats and biggest jumps ---- */
 const restp={p6:6,p7:7,p8:8};
 const stp=(m)=>Object.assign({},m,restp);
 const sdocs=[{round:1,pairs:[],start:stp({p1:1,p2:2,p3:3,p4:4,p5:5})},{round:2,pairs:[],start:stp({p2:1,p1:2,p3:3,p5:4,p4:5})},{round:3,pairs:[],start:stp({p2:1,p3:2,p1:3,p5:4,p4:5})},{round:4,pairs:[],start:stp({p2:1,p3:2,p5:3,p1:4,p4:5})}];
 await setup({ladder:mkLadder({round:5}),pairings:sdocs}); await E(fakeDb2);
 eq('roundRangesText', await E(`[roundRangesText([3,4,5,9]), roundRangesText([7]), roundRangesText([1,3,5]), roundRangesText([])]`), ['3-5, 9','7','1, 3, 5','']);
 eq('podiumTotals: order (total, then #1s)', await E(`podiumTotals().map(function(e){return e.id;})`), ['p2','p3','p1','p5']);
 eq('podiumTotals: counts and totals', await E(`podiumTotals().map(function(e){return [e.roundsOnPodiumCounts,e.total];})`), [[[3,1,0],4],[[0,2,2],4],[[1,1,1],3],[[0,0,1],1]]);
 eq('podiumTotals: which rounds at each place', await E(`podiumTotals().find(function(e){return e.id==="p3";}).roundsOnPodium`), {1:[],2:[3,4],3:[2,5]});
 eq('podiumTotals: round 1 is not counted', await E(`podiumTotals().find(function(e){return e.id==="p1";}).roundsOnPodium[1]`), [5]);
 eq('podiumTotals: players with no podium round are left out', await E(`podiumTotals().some(function(e){return e.id==="p4"||e.id==="p8";})`), false);
 eq('biggestJumps: order and values', await E(`biggestJumps().map(function(e){return [e.id,e.jumpDistance,e.fromRound,e.fromRank,e.toRank];})`), [['p1',3,4,4,1],['p2',1,1,2,1],['p5',1,1,5,4],['p3',1,2,3,2],['p4',1,4,5,4]]);
 eq('biggestJumps: round 1 to 2 counts', await E(`biggestJumps().some(function(e){return e.fromRound===1;})`), true);
 eq('biggestJumps: a tie goes to the earlier round', await E(`biggestJumps().find(function(e){return e.id==="p5";}).fromRound`), 1);
 eq('biggestJumps: players who never climbed are left out', await E(`biggestJumps().some(function(e){return e.id==="p6";})`), false);
 await E(`pairingsDocs=pairingsDocs.filter(function(d){return d.round!==3;})`);
 eq('biggestJumps: no jump across a missing round', await E(`biggestJumps().map(function(e){return e.id+e.fromRound;}).join()`), 'p14,p21,p51,p44');
 await setup({ladder:mkLadder({round:5}),pairings:sdocs}); await E(fakeDb2);
 await E(`ladder.players=ladder.players.filter(function(p){return p.id!=="p5";}); knownNamesCache=null`);
 eq('podiumTotals: a player who left the ladder is marked', await E(`podiumTotals().find(function(e){return e.id==="p5";}).onLadder`), false);
 ok('podiumStatsView shows the table, the off-ladder note and rounds', await E(`(function(){var t=podiumStatsView().textContent;return t.indexOf("Podium Stats")>=0&&t.indexOf("(off ladder)")>=0&&t.indexOf("#3: round 4")>=0&&t.indexOf("rounds 3-4")>=0;})()`));
 ok('biggestJumpView shows the largest jump and no round 1 exclusion', await E(`(function(){var t=biggestJumpView().textContent;return t.indexOf("Biggest Jump")>=0&&t.indexOf("3 ranks, Round 4-5 (#4 to #1)")>=0&&t.indexOf("Round 1 is not counted")<0;})()`));
 await setup({ladder:mkLadder({round:1})}); await E(fakeDb2);
 ok('both stats pages have empty states', await E(`/No rounds have been loaded/.test(podiumStatsView().textContent) && /No rank changes/.test(biggestJumpView().textContent) && /Podium Stats/.test(podiumStatsView().textContent)`));
 await setup({ladder:mkLadder({round:5}),pairings:sdocs}); await E(fakeDb2);
 ok('the profile page shows podium rounds and the biggest jump', await E(`(function(){profileId="p1";profileDraft=null;var t=profileRankingsSection("p1",0,true,[{round:1,rank:1}]).textContent;return t.indexOf("1 Round at #1")>=0&&t.indexOf("3 ranks")>=0&&t.indexOf("Round 4-5 (#4 to #1)")>=0;})()`));

 /* ---- export and restore ---- */
 const fakeDb3=`window.__msgs=[]; window.__ops=[]; window.__dl=[]; window.__failOn=null; window.__declineDownload=false; toast=function(t,e){window.__msgs.push((e?"ERR: ":"")+t);};
   if (typeof syncMe==="function") syncMe=function(){};
   var colNames={pairings:"pairingsDocs",challenges:"challenges",byesAndRevocations:"byesAndRevocations",inactivity:"inactivityDocs",cards:"cardDocs",profiles:"profileDocs"};
   function getL(c){return eval(colNames[c]);} function setL(c,a){ if(c==="pairings") pairingsDocs=a; else if(c==="challenges") challenges=a; else if(c==="byesAndRevocations") byesAndRevocations=a; else if(c==="inactivity") inactivityDocs=a; else if(c==="cards") cardDocs=a; else profileDocs=a; }
   db={ collection:function(c){return {add:function(d){window.__ops.push("add "+c); var l=getL(c).slice(); l.push(Object.assign({id:"n"+window.__ops.length},d)); setL(c,l); return Promise.resolve();}};},
        doc:function(p){var parts=p.split("/");return {
          set:function(d){ if(window.__failOn===p) return Promise.reject(new Error("boom")); window.__ops.push("set "+p); if(p==="ladder/current"){ ladder=d; return Promise.resolve(); } var l=getL(parts[0]).filter(function(x){return x.id!==parts[1];}); l.push(Object.assign({id:parts[1]},d)); setL(parts[0],l); return Promise.resolve(); },
          delete:function(){ window.__ops.push("delete "+p); setL(parts[0],getL(parts[0]).filter(function(x){return x.id!==parts[1];})); return Promise.resolve(); } };} };
   downloads={save:function(o){ if(window.__declineDownload) return Promise.reject({code:"declined"}); window.__dl.push(o); return Promise.resolve(); }};
   XLSX={utils:{book_new:function(){return {s:[]};},book_append_sheet:function(wb,ws,n){wb.s.push([n,ws]);},aoa_to_sheet:function(a){return a;}},write:function(wb){window.__wb=wb;return "buf";}};
   canWrite=true; viewingAsModerator=true; backupToRestore=null; restoreMessage="";`;
 const xp1={id:'round-1',round:1,start:{p1:1,p2:2,p3:3,p4:4,p5:5,p6:6,p7:7,p8:8},pairs:[{blackId:'p3',blackName:'P3',whiteId:'p5',whiteName:'P5',blackRank:3,whiteRank:5,result:'1F-0F',link:'https://lichess.org/abc'},{blackId:'p1',blackName:'P1',whiteId:'p2',whiteName:'P2',blackRank:1,whiteRank:2,result:'0F-0F'}]};
 await setup({ladder:mkLadder({round:2}),pairings:[xp1],challenges:[ch('p5','p3',7)],byesAndRevocations:[{id:'m1',type:'bye',playerId:'p4',round:2,at:1796000000000}]}); await E(fakeDb3);
 eq('utcTimeText', await E(`[utcTimeText(1796000000000), utcTimeText("x"), utcTimeText(5)]`), ['2026-11-30 00:53 UTC','x',5]);
 eq('gamesSheetRows: White, Black and the challenger, results use the standard notation', await E(`gamesSheetRows(pairingsDocs)`), [["Round","Pairing","White","Black","White rank","Black rank","Result","Game link","Source","Challenger"],[1,1,'P5','P3',5,3,'1F-0F','https://lichess.org/abc','','P5'],[1,2,'P2','P1',2,1,'0F-0F','','','P2']]);
 eq('byesSheetRows: all rounds, one round, none', await E(`[byesSheetRows(null).length, byesSheetRows(2).length, byesSheetRows(1).length]`), [2,2,1]);
 eq('byesSheetRows: a row', await E(`byesSheetRows(null)[1]`), [2,'P4','2026-11-30 00:53 UTC']);
 eq('ladderSheetRows: rank, name, immune, bye', await E(`ladderSheetRows().slice(0,2).concat([ladderSheetRows()[4]])`), [["Rank","Name","Immune","Bye"],[1,'P1','no','no'],[4,'P4','no','yes']]);
 eq('challengesSheetRows: readable columns, no empty Resolved column', await E(`challengesSheetRows()[0].slice(0,7)`), ["Round","Challenger","Challenger rank","Challenged","Challenged rank","Choice number","Sent at"]);
 eq('ranksSheetRows: one row per player per round, in rank order', await E(`[ranksSheetRows().length, ranksSheetRows()[1], ranksSheetRows()[8]]`), [9,[1,1,'P1'],[1,8,'P8']]);
 await E(`profileDocs=[{id:"p2",availability:"evenings"},{id:"gone",availability:"x"}]`);
 eq('profilesSheetRows: status and saved fields, and profile-only players', await E(`(function(){var r=profilesSheetRows();return [r[0].slice(0,3), r.filter(function(x){return x[0]==="P2";})[0].slice(0,3), r.filter(function(x){return x[0]==="gone";})[0].slice(0,2)];})()`), [["Name","Status","availability"],['P2','On ladder','evenings'],['gone','Withdrawn']]);
 eq('allDataSheets: tab names', await E(`allDataSheets().map(function(x){return x[0];})`), ['Ladder','Games','Ranks At Round Start','Challenges','Byes','Inactivity','Cards','Profiles']);
 eq('currentRoundSheets: tab names', await E(`currentRoundSheets().map(function(x){return x[0];})`), ['Ladder','Games','Challenges','Byes']);
 await E(`exportAllToExcel()`); await p.waitForTimeout(80);
 eq('exportAllToExcel saves one .xlsx with every tab', await E(`[window.__dl.length, /^4545-ladder-all-data-\\d{4}-\\d\\d-\\d\\d\\.xlsx$/.test(window.__dl[0].filename), window.__wb.s.length]`), [1,true,8]);
 await E(`window.__dl=[]; downloadFullBackup()`); await p.waitForTimeout(80);
 const bk=await E(`JSON.parse(window.__dl[0].data)`);
 eq('Full Backup: header fields', [bk.app,bk.version,bk.round], ['4545-ladder-backup',3,2]);
 eq('Full Backup: every collection, no players list', [Object.keys(bk).filter(k=>['ladder','pairings','challenges','byesAndRevocations','inactivity','cards','profiles'].includes(k)).length, 'players' in bk], [7,false]);
 eq('Full Backup: keeps document ids', [bk.pairings[0].round, bk.challenges[0].id, bk.byesAndRevocations[0].id], [1,'c7','m1']);
 /* choosing a backup file */
 const choose=async(text)=>{ await E(`chooseBackupFile(new File([${JSON.stringify(text)}],"b.json"))`); await p.waitForTimeout(150); return E(`[!!backupToRestore, restoreMessage]`); };
 eq('chooseBackupFile: a valid backup is kept for confirmation', (await choose(JSON.stringify(bk)))[0], true);
 eq('chooseBackupFile: the summary describes it', await E(`/round 2, 8 players, 1 saved rounds, 1 challenges, 1 byes and revocations, 0 cards, 2 profiles/.test(backupSummary(backupToRestore))`), true);
 eq('chooseBackupFile: not JSON', await choose('nope'), [false,"That file isn't a ladder backup. Choose a file made with Full Backup (JSON)."]);
 eq('chooseBackupFile: wrong shape', (await choose('{"ladder":{},"pairings":5}'))[0], false);
 eq('chooseBackupFile: another app\'s file', (await choose(JSON.stringify(Object.assign({},bk,{app:"other"}))))[0], false);
 eq('chooseBackupFile: a backup from before the renames is refused with its own message', await choose(JSON.stringify(Object.assign({},bk,{version:2}))), [false,"This backup was made before the saved data was renamed, so it can't be restored here."]);
 eq('chooseBackupFile: a newer version is refused with its own message', await choose(JSON.stringify(Object.assign({},bk,{version:4}))), [false,"This backup was made by a newer version of the page, so it can't be restored here."]);
 ok('restore warning mentions the automatic safety copy and that it can be cancelled', await (async()=>{ await choose(JSON.stringify(bk)); return E(`(function(){var t=restoreBlock().textContent;return /prepared for download automatically/.test(t)&&/safely cancel that download/.test(t);})()`); })());
 /* restoring */
 const backup={app:'4545-ladder-backup',version:2,round:9,ladder:{round:9,players:[{id:'p1',name:'P1',earnedImmune:false}],challengeReach:5},pairings:[{id:'round-1',round:1,pairs:[]}],challenges:[],byesAndRevocations:[],inactivity:[],cards:[{id:'k1',playerId:'p1',name:'P1',type:'yellow',round:1}],profiles:[]};
 const startRestore=async(extra)=>{ await setup({ladder:mkLadder({round:2}),pairings:[xp1],challenges:[ch('p5','p3',7)]}); await E(fakeDb3); await E(`cardDocs=[{id:"k1",playerId:"p1",name:"old",type:"red",round:1},{id:"k2",playerId:"p2",name:"P2",type:"yellow",round:1}]; backupToRestore=${JSON.stringify(backup)};${extra||''} restoreFromBackup()`); await p.waitForTimeout(300); };
 await startRestore();
 eq('restore: the safety copy is offered first', await E(`[window.__dl.length, /^4545-ladder-safety-copy-/.test(window.__dl[0].filename), JSON.parse(window.__dl[0].data).round]`), [1,true,2]);
 eq('restore: order of operations', await E(`[window.__ops[0], window.__ops[window.__ops.length-1], window.__ops.indexOf("set ladder/current")===window.__ops.length-1, window.__ops.filter(function(o){return /^delete/.test(o);}).sort().join()]`), ['set pairings/round-1','set ladder/current',true,'delete cards/k2,delete challenges/c7']);
 eq('restore: the data now matches the backup', await E(`[ladder.round, cardDocs.map(function(k){return k.id+":"+k.name;}), challenges.length, pairingsDocs.map(function(d){return d.round;}), !!backupToRestore]`), [9,['k1:P1'],0,[1],false]);
 ok('restore: success message', (await E(`window.__msgs`)).some(m=>/Backup restored/.test(m)));
 await startRestore('window.__declineDownload=true;');
 eq('restore: continues when the safety copy is cancelled', await E(`[window.__dl.length, ladder.round, !!backupToRestore]`), [0,9,false]);
 await startRestore('window.__failOn="cards/k1";');
 ok('restore: a failure says how far it got and keeps the file loaded', await E(`[!!backupToRestore, /Restore stopped partway \\(1 of 5 steps done\\)/.test(restoreMessage), ladder.round]`).then(r=>r[0]&&r[1]&&r[2]===2));
 await E(`window.__failOn=null; window.__ops=[]; restoreFromBackup()`); await p.waitForTimeout(300);
 eq('restore: running it again finishes the job', await E(`[ladder.round, !!backupToRestore, restoreMessage]`), [9,false,'']);
 /* ---- pairing algorithm: helpers, history and every skip reason ---- */
 const flagged=(...imm)=>mkLadder({players:ids.map(i=>({id:i,name:i.toUpperCase(),earnedImmune:imm.includes(i)}))});
 const full=async(o,forced,banned)=>{ await setup(o); return E(`(function(){var r=computePairings(challengeState(),${JSON.stringify(forced||[])},${JSON.stringify(banned||[])});return JSON.parse(JSON.stringify({pairs:r.pairs.map(function(x){return {targetId:x.targetId,challengerId:x.challengerId,targetRank:x.targetRank,challengerRank:x.challengerRank,source:x.source,choice:x.choice,repeatRound:x.repeatRound};}),unpaired:r.unpaired,byes:r.byes,others:r.others}));})()`); };
 const fo=await full({ladder:mkLadder({round:5}),challenges:[ch('p6','p3',1),ch('p5','p4',1)]});
 eq('computePairings: pairs come back in order of the challenger rank (the saved order)', fo.pairs.map(x=>x.challengerRank), [5,6]);
 const pr=(round,pairs)=>({id:'round-'+round,round,pairs:pairs.map(x=>({blackId:x[0],whiteId:x[1],result:'1-0'}))});
 await setup({ladder:mkLadder()});
 eq('pairingKey: same key in either order', await E(`[pairingKey("a","b"), pairingKey("b","a")]`), ['a|b','a|b']);
 await setup({ladder:mkLadder({round:6}),pairings:[pr(1,[['p1','p2']]),pr(2,[['p3','p4']]),pr(3,[['p2','p1']]),pr(5,[['p5','p6']]),pr(6,[['p7','p8']])]});
 eq('recentPairingRounds: only the 3 rounds before this one, newest round kept', await E(`Array.from(recentPairingRounds().entries())`).then(a=>a.sort()), [['p1|p2',3],['p5|p6',5]]);
 await setup({ladder:mkLadder({round:4}),pairings:[pr(4,[['p7','p8']]),pr(2,[['p1','p3']]),pr(1,[['p1','p2']]),pr(3,[['p5','p6']])]});
 eq('lastOpponentById: most recent earlier opponent, ignores the current round', await E(`lastOpponentById()`), {p1:'p3',p2:'p1',p3:'p1',p5:'p6',p6:'p5'});
 eq('playedLastRoundTogether: true only when both last games were against each other', await E(`[playedLastRoundTogether("p1","p3"), playedLastRoundTogether("p1","p2"), playedLastRoundTogether("p5","p6"), playedLastRoundTogether("p5","p1")]`), [true,false,true,false]);
 /* computePairings */
 let f=await full({ladder:mkLadder(),challenges:[ch('p5','p3')]});
 eq('computePairings: challenger and challenged player with ranks and choice number (no colours yet)', f.pairs, [{targetId:'p3',challengerId:'p5',targetRank:3,challengerRank:5,source:'challenge',choice:1,repeatRound:null}]);
 eq('computePairings: players neither challenging nor paired are listed as others', f.others, ['p1','p2','p4','p6','p7','p8']);
 f=await full({ladder:flagged('p6'),challenges:[ch('p5','p4',1),ch('p6','p4',2)],byesAndRevocations:[{id:'m',type:'revoke',playerId:'p6',at:5}]});
 eq('computePairings: a player who earned immunity (even if revoked) is paired before higher-ranked players', f.pairs.map(x=>x.targetId+'<'+x.challengerId), ['p4<p6']);
 f=await full({ladder:mkLadder(),challenges:[ch('p5','p3',1),Object.assign(ch('p5','p4',2),{preference:2})],byesAndRevocations:[{id:'m',type:'bye',playerId:'p3',round:3,at:1}]});
 eq('computePairings: falls back to the second choice and reports its number', f.pairs.map(x=>x.targetId+'<'+x.challengerId+':'+x.choice), ['p4<p5:2']);
 f=await full({ladder:mkLadder(),challenges:[ch('p5','p3',5),ch('p5','p4',2)]});
 eq('computePairings: equal preference, the earlier challenge comes first', f.pairs.map(x=>x.targetId+'<'+x.challengerId), ['p4<p5']);
 f=await full({ladder:mkLadder(),challenges:[ch('p6','p2')]});
 eq('reason: out of reach', f.unpaired[0].reasons, ['P2 is out of reach']);
 f=await full({ladder:mkLadder(),challenges:[ch('p5','p3')]},[],[{challengerId:'p5',targetId:'p3'}]);
 eq('reason: removed pairing', f.unpaired[0].reasons, ['the pairing with P3 was removed']);
 f=await full({ladder:mkLadder(),challenges:[ch('p3','p1')],pairings:[pr(2,[['p1','p3']])]});
 eq('reason: last game was against them', f.unpaired[0].reasons, ['your last game was against P1']);
 f=await full({ladder:flagged('p3'),challenges:[ch('p5','p3')]});
 eq('reason: immune', f.unpaired[0].reasons, ['P3 is immune']);
 f=await full({ladder:mkLadder(),challenges:[ch('p5','p3')],byesAndRevocations:[{id:'m',type:'bye',playerId:'p3',round:3,at:1}]});
 eq('reason: on a bye, and byes are listed', [f.unpaired[0].reasons, f.byes], [['P3 is on a bye'],['p3']]);
 f=await full({ladder:mkLadder(),challenges:[ch('p5','p3',1),ch('p6','p3',2)]});
 eq('reason: already paired', f.unpaired.map(u=>u.id+':'+u.reasons.join()), ['p6:P3 is already paired']);
 f=await full({ladder:flagged('p3'),challenges:[ch('p3','p1',1),ch('p5','p3',2)],byesAndRevocations:[{id:'m',type:'revoke',playerId:'p3',at:5}]});
 eq('computePairings: an earned-immunity player is paired first, so others find them already paired', [f.pairs.map(x=>x.targetId+'<'+x.challengerId), f.unpaired.map(u=>u.id+':'+u.reasons.join())], [['p1<p3'],['p5:P3 is already paired']]);
 f=await full({ladder:flagged('p5','p3'),challenges:[ch('p5','p3',1),ch('p6','p5',2)]});
 eq('computePairings: unpaired entries list their choices and who asked for them', f.unpaired.map(u=>[u.id,u.choices,u.by,u.rank]).sort(), [['p5',['P3'],['P6'],5],['p6',['P5'],[],6]]);
 await setup({ladder:mkLadder({players:ids.map(i=>({id:i,name:i.toUpperCase(),earnedImmune:false}))}),pairings:[{id:'round-2',round:2,start:{p1:1,p2:2,p3:3,p4:4,p5:5,p6:6,p7:7},pairs:[]}],challenges:[ch('p8','p1')]});
 eq('computePairings: a new player can challenge anyone above them', await E(`computePairings(challengeState(),[]).pairs.map(function(x){return x.targetId+"<"+x.challengerId;})`), ['p1<p8']);
 f=await full({ladder:mkLadder(),challenges:[ch('p5','p3',1),Object.assign(ch('p5','p4',2),{preference:2})],pairings:[pr(1,[['p5','p3']]),pr(2,[['p6','p3']])]});
 eq('computePairings: prefers a fresh opponent over a recent repeat, even if ranked second', f.pairs.map(x=>x.targetId+'<'+x.challengerId+':'+x.repeatRound), ['p4<p5:null']);
 f=await full({ladder:mkLadder(),challenges:[ch('p5','p3')],pairings:[pr(1,[['p5','p3']]),pr(2,[['p6','p3']])]});
 eq('computePairings: uses the repeat when it is the only choice and reports its round', f.pairs.map(x=>x.targetId+'<'+x.challengerId+':'+x.repeatRound), ['p3<p5:1']);
 f=await full({ladder:mkLadder(),challenges:[ch('p6','p5')]},[{challengerId:'p6',targetId:'p4'},{challengerId:'p6',targetId:'p3'},{challengerId:'zz',targetId:'p1'},{challengerId:'p2',targetId:'p2'},{challengerId:'p7',targetId:'p4'}]);
 eq('computePairings: forced pairs go first, invalid or taken ones are ignored', f.pairs.map(x=>x.targetId+'<'+x.challengerId+':'+x.source), ['p4<p6:manual']);
 eq('computePairings: a forced player is not also paired by their own challenge', f.unpaired, []);
 f=await full({ladder:mkLadder(),challenges:[ch('p7','p6',1),ch('p5','p3',2)]});
 eq('computePairings: pairs are sorted by the challenged player\'s rank', f.pairs.map(x=>x.targetRank), [3,6]);
 /* savePairings */
 await setup({ladder:mkLadder(),pairings:[]}); await E(fakeDb3);
 await E(`ladder=${JSON.stringify(mkLadder())}; pairingAttempts=[{n:2,res:{pairs:[{targetId:"p3",challengerId:"p5",targetName:"P3",challengerName:"P5",targetRank:3,challengerRank:5},{targetId:"p1",challengerId:"p7",targetName:"P1",challengerName:"P7",targetRank:1,challengerRank:7},{targetId:"p4",challengerId:"p6",targetName:"P4",challengerName:"P6",targetRank:4,challengerRank:6}],byes:["p2"],unpaired:[],others:[],forced:[],banned:[]}}]; savePairings(pairingAttempts[0])`); await p.waitForTimeout(100);
 eq('savePairings: writes pairings/round-N, pairs by challenger rank (challenger White, rule off), byes and starting ranks', await E(`(function(){var d=pairingsDocs.find(function(x){return x.id==="round-3";});return [window.__ops, d.round, d.pairs.map(function(x){return x.whiteId;}), d.byes, Object.keys(d.start).length, typeof d.savedAt];})()`), [['set pairings/round-3'],3,['p5','p6','p7'],['p2'],8,'number']);
 eq('savePairings: clears the attempts and says which attempt was saved', await E(`[pairingAttempts.length, window.__msgs.some(function(m){return /Pairings Attempt 2 saved for round 3/.test(m);})]`), [0,true]);
 /* ---- stylesheet ---- */
 const origHtml=fs.readFileSync(file,'utf8');
 const inl=origHtml.match(/\/\* BEGIN style\.css[^\n]*\n([\s\S]*?)\n\/\* END style\.css \*\//);
 ok('stylesheet: the page links to style.css or carries an identical inlined copy', linked ? cssText.length>1000 : (inl && inl[1]===cssText.replace(/\n+$/,'')));
 const darkBlock=(re)=>{ const m=cssText.match(re); return m ? m[1].replace(/\s+/g,' ').trim() : null; };
 const darkMedia=darkBlock(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{([\s\S]*?)\}\s*\}/);
 const darkAttr=darkBlock(/:root\[data-theme="dark"\] \{([\s\S]*?)\}/);
 ok('stylesheet: the two dark palettes are identical', darkMedia && darkMedia===darkAttr);
 const cssNoComments=cssText.replace(/\/\*[\s\S]*?\*\//g,'');
 const cssClasses=[...new Set((cssNoComments.replace(/\{[^}]*\}/g,'{}').match(/\.[A-Za-z_][\w-]*/g)||[]).map(x=>x.slice(1)))];
 const scriptText=origHtml.replace(/<style>[\s\S]*?<\/style>/,'');
 const unusedClasses=cssClasses.filter(c=>!/^res-(win|loss|draw)$/.test(c) && c!=='account-bar' /* only the GitHub site's sign-in bar uses it */ && !new RegExp('(^|[^\\w-])'+c.replace(/-/g,'\\-')+'([^\\w-]|$)').test(scriptText));
 eq('stylesheet: every class in style.css is used by the page code', unusedClasses, []);
 ok('no page errors', errs.length===0);
 await setup({ladder:mkLadder({round:5}),pairings:[{id:'round-5',round:5,pairs:[{whiteId:'p2',blackId:'p1',whiteName:'P2',blackName:'P1'}]}]});
 const selTab=async()=>{ const r=await E(`(function(){var t=document.querySelector("[role=tab][aria-selected=true]");return t?t.textContent:"NOTABS:"+appEl.textContent.slice(0,200)})()`); return r; };
 await E(`dbMissing=false; loadError=null; dataLoaded.ladder=true; profileId=null; isModerator=true; viewingAsModerator=false; currentTab="ladder"; render();`);
 eq('asked-for greyed tab: before moderator status is known, shows Current Pairings', await selTab(), 'Current Pairings');
 await E(`viewingAsModerator=true; render();`);
 eq('asked-for greyed tab: once the moderator is recognised, Issue Challenges is shown', await selTab(), 'Issue Challenges');
 await E(`viewingAsModerator=false; isModerator=false; currentTab=null; render();`);
 /* ---- colours ---- */
 await setup({ladder:mkLadder({round:10}),pairings:[]});
 const G=(w,b,res)=>({whiteId:w,blackId:b,whiteName:w.toUpperCase(),blackName:b.toUpperCase(),result:res===undefined?'1-0':res});
 const docs12=[{id:'round-1',round:1,pairs:[G('p1','p3'),G('p4','p2'),G('p5','p6')]},{id:'round-2',round:2,pairs:[G('p1','p7'),G('p4','p8'),G('p6','p2')]}];
 const setDocs=d=>E(`pairingsDocs=${JSON.stringify(d)}; ladder.balancedColors=true; ladder.colorBalanceFromRound=1; flipCoin=function(){return true;};`);
 await setDocs(docs12);
 const pref=h=>E(`colorPreference(${JSON.stringify(h.split('').map((c,i)=>({round:i+1,colour:c})))})`);
 eq('colorPreference: no games means no preference', await pref(''), {colour:null,strength:0,difference:0});
 eq('colorPreference: two Whites in a row is absolute for Black', await pref('WW'), {colour:'B',strength:3,difference:2});
 eq('colorPreference: a difference beyond one is absolute even when the last two differ', await pref('WWWBW'), {colour:'B',strength:3,difference:3});
 eq('colorPreference: difference of one is strong', await pref('BWB').then(x=>[x.colour,x.strength]), ['W',2]);
 eq('colorPreference: difference zero is mild, alternating from the last game', await pref('BW').then(x=>[x.colour,x.strength]), ['B',1]);
 eq('colorPreference: same colour in the last two games is absolute even at difference 0', await pref('WBB').then(x=>[x.colour,x.strength,x.difference]), ['W',3,-1]);
 const wpw=(a,ar,b,br,r)=>E(`whoPlaysWhite({id:"${a}",rank:${ar}},{id:"${b}",rank:${br}},${r||10})`);
 eq('whoPlaysWhite rule 1: both preferences granted', await wpw('p1',1,'p2',2), 'p2');
 eq('whoPlaysWhite rule 2: the stronger preference wins (absolute beats strong)', await wpw('p1',1,'p5',5), 'p5');
 eq('whoPlaysWhite rule 4: equal strength, no history difference, the higher ranked player gets their preference', await wpw('p1',1,'p4',4), 'p4');
 eq('whoPlaysWhite rule 4: the other way round', await wpw('p1',5,'p4',1), 'p1');
 await setDocs(docs12.concat([{id:'round-3',round:3,pairs:[G('p1','p3')]}]));
 eq('whoPlaysWhite rule 2: both absolute, the wider colour difference wins', await wpw('p1',5,'p4',1), 'p4');
 eq('playedColors: rounds before the round asked about, from the start round, in order', await E(`playedColors("p1",3,2)`), [{round:2,colour:'W'}]);
 await setDocs([{id:'round-1',round:1,pairs:[G('p1','p3','1F-0F'),G('p4','p2')]},{id:'round-2',round:2,pairs:[G('p1','p7','0F-0F'),G('p4','p8')]}]);
 eq('playedColors: forfeits are left out', await E(`[playedColors("p1",10,1).length,playedColors("p4",10,1).length]`), [0,2]);
 await setDocs(docs12); await E(`ladder.colorBalanceFromRound=5`);
 eq('whoPlaysWhite rule 3: no counted games, alternate from the latest round they differed (all history is looked at)', await wpw('p1',1,'p2',2), 'p2');
 eq('whoPlaysWhite rule 5: nothing else decides, the coin does', await wpw('p1',1,'p4',4), 'p1');
 await E(`ladder.balancedColors=false`);
 eq('colorFields: rule off, the challenger plays White', await E(`colorFields({challengerId:"p5",targetId:"p3",challengerName:"P5",targetName:"P3",challengerRank:5,targetRank:3},10)`), {whiteId:'p5',blackId:'p3',whiteName:'P5',blackName:'P3',whiteRank:5,blackRank:3,colorRule:'challenger'});
 await setDocs(docs12);
 eq('colorFields: rule on, colours follow the balancing rules (p2 owed White)', await E(`colorFields({challengerId:"p1",targetId:"p2",challengerName:"P1",targetName:"P2",challengerRank:1,targetRank:2},10)`), {whiteId:'p2',blackId:'p1',whiteName:'P2',blackName:'P1',whiteRank:2,blackRank:1,colorRule:'balanced'});
 eq('withColors: a pair that was already saved keeps its colours, a new pair is allocated', await E(`withColors([{challengerId:"p1",targetId:"p2",challengerName:"P1",targetName:"P2",challengerRank:1,targetRank:2},{challengerId:"p5",targetId:"p3",challengerName:"P5",targetName:"P3",challengerRank:5,targetRank:3}],[{whiteId:"p1",blackId:"p2",whiteName:"P1",blackName:"P2",whiteRank:1,blackRank:2,colorRule:"swapped"}],10).map(function(g){return [g.whiteId,g.blackId,g.colorRule];})`), [['p1','p2','swapped'],['p3','p5','balanced']]);
 eq('challengerOutcome: 1-0 is a loss for a challenger who had Black', await E(`[challengerOutcome({challengerId:"a",targetId:"b",whiteId:"b",blackId:"a",result:"1-0"}),challengerOutcome({challengerId:"a",targetId:"b",whiteId:"a",blackId:"b",result:"1-0"}),challengerOutcome({whiteId:"a",blackId:"b",result:"0-1"}),challengerOutcome({whiteId:"a",blackId:"b",result:"0.5-0.5"}),challengerOutcome({whiteId:"a",blackId:"b",result:""})]`), ['loss','win','loss','draw',null]);
 eq('game accessors fall back to White/Black on older games', await E(`(function(){var g={whiteId:"w",blackId:"b",whiteName:"W",blackName:"B",whiteRank:4,blackRank:2};return [gameChallengerId(g),gameTargetId(g),gameChallengerName(g),gameTargetName(g),gameChallengerRank(g),gameTargetRank(g)];})()`), ['w','b','W','B',4,2]);
 await setup({ladder:mkLadder({round:5}),pairings:[]});
 const laBase=await E(`players().map(function(p){return p.id;}).join()`);
 const la=await E(`ladderAfterResults({pairs:[{challengerId:"p5",targetId:"p3",challengerRank:5,targetRank:3,whiteId:"p3",blackId:"p5",result:"0-1"}]}).map(function(p){return p.id;}).join()`);
 ok('ladderAfterResults: a challenger who had Black and won moves above the player they challenged', la.indexOf('p5')<la.indexOf('p3') && la!==laBase);
 const la2=await E(`ladderAfterResults({pairs:[{challengerId:"p5",targetId:"p3",challengerRank:5,targetRank:3,whiteId:"p3",blackId:"p5",result:"1-0"}]}).map(function(p){return p.id;}).join()`);
 eq('ladderAfterResults: the challenger lost with Black (1-0), so nothing moves', la2, laBase);
 eq('colour settings box: a switch and the start round', await E(`(function(){var b=colorSettingsBlock();return [b.querySelectorAll('input[type=checkbox]').length,b.querySelector('#set-balance-from').value];})()`), [1,'20']);
 /* ---- Matchups To Watch ---- */
 const names=['p1','p2','p3','p4','p5','p6','p7','p8'];
 const W_start=(order)=>{const o={};(order||names).forEach((id,k)=>o[id]=k+1);return o;};
 const W_game=(w,b,res,order)=>{const st=W_start(order);return {whiteId:w,blackId:b,whiteName:w.toUpperCase(),blackName:b.toUpperCase(),whiteRank:st[w],blackRank:st[b],result:res===undefined?'1-0':res};};
 const W_doc=(n,pairs,order,drop)=>{const st=W_start(order);(drop||[]).forEach(id=>delete st[id]);return {id:'round-'+n,round:n,start:st,pairs:pairs};};
 const W_pre={id:'round-0',round:0,start:{},pairs:[['p1','p2'],['p3','p4'],['p5','p6'],['p7','p8']].map(x=>W_game(x[0],x[1],'0.5-0.5'))};
 const W_tags0=async(docs,r,idx)=>W_tags(docs,r,idx,true);
 const W_tags=async(docs,r,idx,bare)=>{await setup({ladder:mkLadder({round:r}),pairings:bare?docs:[W_pre].concat(docs)});return E(`(function(){var d=pairingsDocs.find(function(x){return x.round===${r};});var H=watchHistory(${r});var t=watchTags(d.pairs[${idx||0}],H);return {names:t.map(function(x){return x.name;}).sort(),points:watchPoints(t)};})()`);};
 const W_hist=(n,res)=>{const a=[];for(let m=1;m<=n;m++)a.push(W_doc(m,[W_game('p3','p1',res&&res[m-1]),W_game('p6','p5','1-0')]));return a;};
 let wt=await W_tags([W_doc(9,[W_game('p6','p2','')])],9);
 eq('Matchups To Watch: a challenge from outside the top 3 into it is a Palace Coup (3 pts)', wt, {names:['Palace Coup'],points:3});
 wt=await W_tags([W_doc(9,[W_game('p3','p2','')])],9); eq('Matchups To Watch: two podium players is a Courtiers\' Brawl (2 pts)', wt, {names:["Courtiers' Brawl"],points:2});
 wt=await W_tags([W_doc(9,[W_game('p7','p4','')])],9); eq('Matchups To Watch: a challenge for #4 or #5 is Noble Aspirations (2 pts)', wt, {names:['Noble Aspirations'],points:2});
 wt=await W_tags([W_doc(9,[W_game('p7','p6','')])],9); eq('Matchups To Watch: a game with no stakes earns nothing', wt, {names:[],points:0});
 wt=await W_tags([W_doc(9,[W_game('p6','p1','')])],9); ok('#1 never held before and not at the start of the last 5 rounds is a New Regime (5 pts), counted instead of Palace Coup', wt.names.indexOf('New Regime')>=0 && wt.points===5);
 const top=(n,id)=>W_doc(n,[],[id].concat(names.filter(x=>x!==id)));
 wt=await W_tags([top(1,'p1'),top(2,'p2'),top(3,'p2'),top(4,'p2'),top(5,'p2'),top(6,'p2'),top(7,'p2'),W_doc(8,[W_game('p6','p1','')])],8); ok('#1 who held it before, away for more than 5 rounds, is Re-Crowned (3 pts)', wt.names.indexOf('Re-Crowned')>=0 && wt.names.indexOf('New Regime')<0);
 wt=await W_tags([top(1,'p1'),top(2,'p1'),top(3,'p2'),top(4,'p2'),W_doc(5,[W_game('p6','p1','')])],5); ok('#1 back after a short spell away is a Serial Usurper', wt.names.indexOf('Serial Usurper')>=0 && wt.names.indexOf('Re-Crowned')<0 && wt.names.indexOf('New Regime')<0);
 wt=await W_tags([top(1,'p3'),top(2,'p3'),top(3,'p3'),top(4,'p3'),W_doc(5,[W_game('p6','p3','',['p3','p1','p2','p4','p5','p6','p7','p8'])],['p3','p1','p2','p4','p5','p6','p7','p8'])],5); ok('three rounds in a row at #1 is a Perpetual Reign (2 pts), and with a Palace Coup the podium family counts once (3 + Crowning Achievement 1)', wt.names.indexOf('Perpetual Reign')>=0 && wt.names.indexOf('Palace Coup')>=0 && wt.names.indexOf('Crowning Achievement')>=0 && wt.points===4);
 const wins=(n,who)=>{const a=[];for(let m=1;m<=n;m++)a.push(W_doc(m,[W_game(who,'p8','1-0')]));return a;};
 wt=await W_tags(wins(3,'p7').concat([W_doc(4,[W_game('p7','p8','')])]),4); ok('3 wins in a row is a Knight\'s Charge (1 pt)', wt.names.indexOf("Knight's Charge")>=0);
 wt=await W_tags(wins(5,'p7').concat([W_doc(6,[W_game('p7','p8','')])]),6); ok('5 wins in a row is a Conqueror\'s March, not a Knight\'s Charge', wt.names.indexOf("Conqueror's March")>=0 && wt.names.indexOf("Knight's Charge")<0);
 wt=await W_tags(wins(3,'p7').concat([W_doc(4,[W_game('p7','p6','1-0'),W_game('p6','p8','1-0')])]).slice(0,3).map((d,k)=>W_doc(k+1,[W_game('p7','p8','1-0'),W_game('p6','p5','1-0')])).concat([W_doc(4,[W_game('p7','p6','')])]),4); ok('both players on 3 wins is a Siege Breaker (3 pts)', wt.names.indexOf('Siege Breaker')>=0);
 wt=await W_tags(wins(3,'p7').concat([W_doc(4,[W_game('p7','p8','0-1')]),W_doc(5,[W_game('p7','p8','')])]),5); ok('a loss ends a streak', wt.names.indexOf("Knight's Charge")<0);
 wt=await W_tags(wins(3,'p7').concat([W_doc(4,[W_game('p7','p8','0.5-0.5')]),W_doc(5,[W_game('p7','p8','')])]),5); ok('a draw ends a win streak', wt.names.indexOf("Knight's Charge")<0);
 wt=await W_tags(wins(3,'p7').concat([W_doc(4,[W_game('p8','p7','1F-0F')]),W_doc(5,[W_game('p7','p8','')])]),5); ok('a forfeit loss ends a streak', wt.names.indexOf("Knight's Charge")<0);
 wt=await W_tags(wins(3,'p7').concat([W_doc(4,[W_game('p7','p8','1F-0F')]),W_doc(5,[W_game('p7','p8','')])]),5); ok('a forfeit win leaves a streak as it was', wt.names.indexOf("Knight's Charge")>=0);
 wt=await W_tags(wins(3,'p7').concat([W_doc(4,[W_game('p7','p8','0F-0F')]),W_doc(5,[W_game('p7','p8','')])]),5); ok('a no-fault forfeit leaves a streak as it was', wt.names.indexOf("Knight's Charge")>=0);
 wt=await W_tags(wins(3,'p7').concat([W_doc(4,[]),W_doc(5,[]),W_doc(6,[]),W_doc(7,[W_game('p7','p8','')])]),7); ok('a streak resets after 3 rounds with no activity', wt.names.indexOf("Knight's Charge")<0);
 const meet=(res)=>res.map((r,k)=>W_doc(k+1,[W_game(k%2?'p4':'p7',k%2?'p7':'p4',r)]));
 wt=await W_tags(meet(['1-0','1-0','0-1']).concat([W_doc(4,[W_game('p7','p4','')])]),4); ok('3 meetings with wins within one is Bitter Rivals (2 pts)', wt.names.indexOf('Bitter Rivals')>=0);
 wt=await W_tags(meet(['1-0','0.5-0.5','0-1']).concat([W_doc(4,[W_game('p7','p4','')])]),4); ok('a drawn game counts as a meeting for Bitter Rivals', wt.names.indexOf('Bitter Rivals')>=0);
 wt=await W_tags(meet(['1-0','0-1']).concat([W_doc(3,[W_game('p7','p4','')])]),3); ok('one player winning every meeting (2 or more) is Flawless Victory (1 pt)', wt.names.indexOf('Flawless Victory')>=0 && wt.names.indexOf('Bitter Rivals')<0);
 wt=await W_tags(meet(['1-0','1F-0F']).concat([W_doc(3,[W_game('p7','p4','')])]),3); ok('a forfeit is not a meeting', wt.names.indexOf('Flawless Victory')<0);
 wt=await W_tags0([W_doc(2,[W_game('p7','p4','')])],2); ok('a first game is an Opening Move', wt.names.indexOf('Opening Move')>=0);
 wt=await W_tags0([W_doc(1,[W_game('p7','p8','1F-0F')]),W_doc(2,[W_game('p7','p4','')])],2); ok('after a forfeited first game, the next game is the Opening Move', wt.names.indexOf('Opening Move')>=0);
 wt=await W_tags0([W_doc(1,[W_game('p7','p8','1-0')]),W_doc(2,[W_game('p7','p4','')])],2); ok('a second game is not an Opening Move', wt.names.indexOf('Opening Move')<0);
 const sp=(n,order,pairs)=>W_doc(n,pairs||[W_game('p7','p8','1-0',order)],order);
 wt=await W_tags([sp(1),sp(2),W_doc(3,[W_game('p6','p4','')])],3); ok('a win giving the challenger their best rank yet is a Pawn Promotion (1 pt)', wt.names.indexOf('Pawn Promotion')>=0 && wt.names.indexOf('Crowning Achievement')<0);
 wt=await W_tags([sp(1),sp(2),W_doc(3,[W_game('p6','p3','')])],3); ok('the same with the podium as the prize is a Crowning Achievement', wt.names.indexOf('Crowning Achievement')>=0 && wt.names.indexOf('Pawn Promotion')<0);
 wt=await W_tags([sp(1,['p1','p2','p3','p4','p5','p6','p7','p8']),sp(2,['p1','p2','p3','p6','p4','p5','p7','p8']),W_doc(3,[W_game('p6','p4','')])],3); ok('no Pawn Promotion when they have been ranked that high before', wt.names.indexOf('Pawn Promotion')<0);
 const climb=(n)=>{const a=[];const o=['p1','p2','p3','p4','p5','p6','p7','p8'];for(let m=1;m<=n;m++){const ord=m<n?['p1','p2','p3','p4','p5','p6','p7','p8']:o;a.push(W_doc(m,[W_game('p8','p7','1-0',ord)],ord));}return a;};
 const rise=[1,2,3,4,5].map(m=>W_doc(m,[W_game('p8','p7','1-0',['p1','p2','p3','p4','p5','p6','p7','p8'])],['p1','p2','p3','p4','p5','p6','p7','p8']).constructor===Object?W_doc(m,[W_game('p8','p7','1-0')]):null);
 const bigLadder=['a1','a2','a3','a4','a5','a6','a7','a8','a9'].concat(['p8']);
 const bl=(m,ord)=>{const st={};ord.forEach((id,k)=>st[id]=k+1);return {id:'round-'+m,round:m,start:st,pairs:[]};};
 await setup({ladder:mkLadder({round:6}),pairings:[bl(1,bigLadder),bl(2,bigLadder),bl(3,bigLadder),bl(4,bigLadder),bl(5,bigLadder),{id:'round-6',round:6,start:Object.assign({},{p8:3,a1:1,a2:2,a3:4}),pairs:[{whiteId:'p8',blackId:'a3',whiteName:'P8',blackName:'A3',whiteRank:3,blackRank:2,result:''}]}]});
 ok('climbing 6 or more places over the last 5 rounds is On the Rise (1 pt)', await E(`(function(){var H=watchHistory(6);var t=watchTags(pairingsDocs[5].pairs[0],H);return t.some(function(x){return x.name==="On the Rise";});})()`));
 const gone=(m,withp)=>W_doc(m,[],names,withp?[]:['p4']);
 wt=await W_tags([W_doc(1,[W_game('p4','p3','1-0')]),gone(2,false),W_doc(3,[W_game('p4','p3','')])],3); ok('a player removed and added again, on their first game back, is Back on the Board', wt.names.indexOf('Back on the Board')>=0);
 wt=await W_tags([W_doc(1,[W_game('p4','p3','1-0')]),gone(2,false),W_doc(3,[W_game('p4','p3','1-0')]),W_doc(4,[W_game('p4','p3','')])],4); ok('and not on their second game back', wt.names.indexOf('Back on the Board')<0);
 wt=await W_tags([W_doc(1,[W_game('p4','p3','1-0')]),W_doc(2,[]),W_doc(3,[W_game('p4','p3','')])],3); ok('an inactive player who was never removed is not Back on the Board', wt.names.indexOf('Back on the Board')<0);
 eq('watchPoints: only the highest podium tag and the highest streak tag count', await E(`watchPoints([watchTag("Palace Coup",""),watchTag("Courtiers' Brawl",""),watchTag("Siege Breaker",""),watchTag("Knight's Charge",""),watchTag("Bitter Rivals",""),watchTag("Opening Move","")])`), 3+3+2+1);
 eq('WATCH_GROUPS: tag names are unique and every tag has points and a meaning', await E(`(function(){var n=[];WATCH_GROUPS.forEach(function(g){g.tags.forEach(function(t){n.push(t.name);if(!(t.points>=1)||!t.text)n.push("BAD");});});return [n.length,new Set(n).size,n.indexOf("BAD")];})()`), [17,17,-1]);
 /* the panel */

 const picksDocs=[W_pre,W_doc(9,[W_game('p6','p2',''),W_game('p7','p8',''),W_game('p4','p1','')])];
 await setup({ladder:mkLadder({round:9}),pairings:picksDocs});
 eq('gamesToWatch: lists games at 3 points or more, best first', await E(`gamesToWatch(pairingsDocs.find(function(x){return x.round===9;})).map(function(x){return [x.index,x.points];})`), [[2,5],[0,3]]);
 ok('Matchups To Watch panel lists them with chips, a sentence and the legend', await E(`(function(){var d=pairingsDocs.find(function(x){return x.round===9;}),p=watchPanel(d,gamesToWatch(d)),t=p.textContent;return /Matchups To Watch/.test(t)&&/2 games/.test(t)&&/New Regime/.test(t)&&/Palace Coup/.test(t)&&/What the Tags Mean/.test(t)&&p.querySelectorAll(".watch").length===2&&p.querySelectorAll(".chip.hype").length>=3&&p.querySelectorAll("table.legend").length===4;})()`));
 ok('Matchups To Watch is hidden when no game reaches 3 points', await E(`(function(){pairingsDocs=[${JSON.stringify(W_pre)},${JSON.stringify(W_doc(9,[W_game('p7','p6','')]))}];var d=pairingsDocs[1];return watchPanel(d,gamesToWatch(d))===null&&gamesToWatch(d).length===0;})()`));
 await setup({ladder:mkLadder({round:9}),pairings:picksDocs});
 ok('Current Pairings shows a sparkle in the first column of each listed game, and the header names the column', await E(`(function(){var d=pairingsDocs.find(function(x){return x.round===9;}),t=currentPairingsTable(d,new Set(gamesToWatch(d).map(function(x){return x.index;})));var rows=[].slice.call(t.querySelectorAll("tbody tr"));return rows.map(function(r){return r.cells[0].querySelectorAll(".pair-spark").length;}).join()==="1,0,1"&&rows.map(function(r){return r.classList.contains("pair-hot")?1:0;}).join()==="1,0,1"&&t.querySelector("th").textContent==="Matchups To Watch";})()`));
 const pp=await E(`(function(){var g={whiteId:"a",blackId:"b",whiteName:"A",blackName:"B",whiteRank:1,blackRank:2,challengerId:"b",targetId:"a"};function f(r){var x=Object.assign({},g,{result:r});return [pairingPill(x,true),pairingPill(x,false)].map(function(e){return e.className+"|"+e.querySelector(".pair-icon").title;});}return {none:f(""),win:f("1-0"),loss:f("0-1"),draw:f("0.5-0.5"),nf:f("0F-0F"),wf:f("1F-0F"),order:[pairingPill(g,true).firstChild.className,pairingPill(g,false).lastChild.className],state:[pairingState({result:"0-1"},true),pairingState({result:"1-0"},true),pairingState({result:"0.5-0.5"},false),pairingState({},true)],broken:pairingRoleIcon(true,"lose").innerHTML!==pairingRoleIcon(true,"win").innerHTML&&pairingRoleIcon(false,"lose").innerHTML!==pairingRoleIcon(false,"win").innerHTML}})()`);
 eq('pairing pills: no result is blue, with a defender shield for White and a challenger sword for Black', pp.none, ['pair-pill none|Defender','pair-pill none|Challenger']);
 eq('pairing pills: a win is green and a loss is red, and the title says which', pp.win, ['pair-pill win|Defender (won)','pair-pill lose|Challenger (lost)']);
 eq('pairing pills: a win for Black turns it around', pp.loss, ['pair-pill lose|Defender (lost)','pair-pill win|Challenger (won)']);
 eq('pairing pills: a draw is yellow for both', pp.draw, ['pair-pill draw|Defender','pair-pill draw|Challenger']);
 eq('pairing pills: a no-fault forfeit stays blue', pp.nf, pp.none); eq('pairing pills: a forfeit win counts as a win', pp.wf, pp.win);
 eq('pairing pills: the icon is on the outer side (left for White, right for Black)', pp.order, ['pair-icon','pair-icon']);
 eq('pairingState reads the result for one side', pp.state, ['lose','win','draw','none']); ok('a lost sword or shield is drawn broken', pp.broken);
 ok('Current Pairings view puts Matchups To Watch between the pairings and the ladder', await E(`(function(){var v=currentPairingsView(pairingsDocs.find(function(x){return x.round===9;}));var h2=[].map.call(v.querySelectorAll("h2, .watch-title"),function(x){return x.textContent;});return h2.indexOf("Pairings")>=0&&h2.indexOf("Pairings")<h2.indexOf("Matchups To Watch")&&h2.indexOf("Matchups To Watch")<h2.indexOf("The Ladder");})()`));
 ok('the last met sentence names the winner or a draw', await E(`(function(){var H=watchHistory(9);return typeof watchLastMet({whiteId:"p6",blackId:"p2",whiteName:"P6",blackName:"P2"},H)==="string";})()`));
 console.log('passed',pass,'failed',fail); failures.forEach(f=>console.log('FAIL',f)); if(errs.length) console.log('page errors',errs);
 await b.close(); process.exit(fail?1:0);
})();
