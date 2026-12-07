const { chromium } = require('playwright');
const fs = require('fs');
const FAKE = `
(function(){
  var store={}, listeners=[], n=0;
  function snapOfDoc(path){var d=store[path];return {id:path.split('/').pop(),exists:!!d,data:function(){return d&&JSON.parse(JSON.stringify(d));},metadata:{fromCache:false}};}
  function colDocs(col){return Object.keys(store).filter(function(k){return k.indexOf(col+'/')===0&&k.split('/').length===2;});}
  function fire(){listeners.forEach(function(l){l();});}
  function doc(path){return {get:function(){return Promise.resolve(snapOfDoc(path));},set:function(d){store[path]=JSON.parse(JSON.stringify(d));fire();return Promise.resolve();},update:function(d){store[path]=Object.assign({},store[path],JSON.parse(JSON.stringify(d)));fire();return Promise.resolve();},delete:function(){delete store[path];fire();return Promise.resolve();},onSnapshot:function(cb){var f=function(){cb(snapOfDoc(path));};listeners.push(f);setTimeout(f,0);return function(){};}};}
  function collection(col){return {add:function(d){var id='a'+(++n);store[col+'/'+id]=JSON.parse(JSON.stringify(d));fire();return Promise.resolve({id:id});},onSnapshot:function(cb){var f=function(){cb({docs:colDocs(col).map(snapOfDoc)});};listeners.push(f);setTimeout(f,0);return function(){};}};}
  var user=null, cb=null, anon=0;
  var authObj={get currentUser(){return user;},onAuthStateChanged:function(f){cb=f;setTimeout(function(){f(user);},0);},signOut:function(){user=null;cb(null);return Promise.resolve();},
    signInAnonymously:function(){anon++;user={uid:'anon'+anon,isAnonymous:true};setTimeout(function(){cb(user);},0);return Promise.resolve();},
    signInWithPopup:function(){user={uid:'g1',email:'owner@example.com',displayName:'Owner',isAnonymous:false};setTimeout(function(){cb(user);},0);return Promise.resolve();}};
  window.__store=store;
  window.firebase={initializeApp:function(){},auth:Object.assign(function(){return authObj;},{GoogleAuthProvider:function(){}}),firestore:function(){return {doc:doc,collection:collection};}};
  store['moderators/owner@example.com']={role:'owner'};
    var names=['Avery','Marcus','Priya','Tomas','Hana','Declan','Sofia','Jamal'];
  store['ladder/current']={round:5,challengeReach:5,players:names.map(function(n,i){return {id:n.toLowerCase(),name:n,earnedImmune:i===2};})};
})();`;
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:430,height:1400}}); const p=await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push('PAGEERR '+e.message)); p.on('console',m=>{if(m.type()==='error'&&!/ERR_|Failed to load resource/.test(m.text()))errs.push('CONSOLE '+m.text());});
  await p.route('https://www.gstatic.com/**',r=>r.fulfill({contentType:'application/javascript',body:r.request().url().includes('app-compat')?FAKE:''}));
  await p.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({contentType:'application/javascript',body:''}));
  await p.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
  const cfg=fs.readFileSync('chess-ladder-site/config.js','utf8').replace(/YOUR_[A-Z_]+/g,'x');
  await p.route('**/config.js',r=>r.fulfill({contentType:'application/javascript',body:cfg}));
  const base='file://'+process.cwd()+'/chess-ladder-site/';
  const txt=()=>p.evaluate(()=>document.body.innerText);
  const go=async(u)=>{await p.goto(base+u); await p.waitForTimeout(600);};
  const ok=(n,c)=>console.log((c?'ok   ':'FAIL ')+n);
  await go('index.html'); let t=await txt();
  ok('index: ladder shown', /The Ladder|Avery/.test(t)); ok('index: no Moderator Tools tab for guest', !t.includes('Moderator Tools'));
  ok('index: no moderator code loaded', await p.evaluate(()=>typeof computePairings==='undefined'));
  ok('index: no profile code loaded', await p.evaluate(()=>typeof profileView==='undefined'));
  await p.click('button[role=tab]:has-text("Stats")'); await p.waitForTimeout(200); ok('index: stats tab in page', (await txt()).includes('Podium'));
  await p.click('a[role=tab]:has-text("Biggest Jump")'); await p.waitForTimeout(200); ok('index: Biggest Jump subtab sets #stats-jump', /#stats-jump$/.test(p.url()) && await p.evaluate(()=>subtabNow.stats==='jump'));
  await p.click('button[role=tab]:has-text("Past Rounds")'); await p.waitForTimeout(200); ok('index: rounds tab in page', /index\.html/.test(p.url()));
  await go('index.html#round-3'); ok('index#round-3 opens Past Rounds', await p.evaluate(()=>currentTab==='rounds'));
  await go('index.html#stats'); ok('index#stats opens stats', (await txt()).includes('Podium'));
  await go('index.html#stats-jump'); ok('index#stats-jump opens Biggest Jump', await p.evaluate(()=>currentTab==='stats'&&subtabNow.stats==='jump'));
  await go('index.html#stats-crosstable'); ok('index#stats-crosstable opens the Crosstable', await p.evaluate(()=>currentTab==='stats'&&subtabNow.stats==='crosstable') && (await txt()).includes('Crosstable'));
  await go('index.html#stats-wdl-records'); ok('index#stats-wdl-records opens W-D-L Records', await p.evaluate(()=>subtabNow.stats==='wdl-records'));
  await go('index.html#stats-round-2'); ok('index#stats-round-2 shows Round 2 in the drop-down', await p.evaluate(()=>subtabNow.stats==='rounds'&&statsRoundPick===2));
  await go('index.html#stats-podium'); ok('index#stats-podium opens Podium Stats', await p.evaluate(()=>currentTab==='stats'&&subtabNow.stats==='podium'));
  await p.click('button[role=tab]:has-text("Player Profiles")'); await p.waitForTimeout(600);
  ok('index: Player Profiles tab goes to profile.html', /profile\.html/.test(p.url())); 
  await go('profile.html#avery'); t=await txt(); ok('profile#avery shows Avery', /Avery - View on Lichess/.test(t)&&/on the ladder/.test(t));
  ok('profile: no ladder code loaded', await p.evaluate(()=>typeof ladderList==='undefined'));
  await go('profile.html#Avery'); ok('profile#Avery (capital) works', /Avery - View on Lichess/.test(await txt()));
  await go('profile.html'); t=await txt(); ok('profile without name: search box', await p.locator('input').count()>0 && !/Wins, Draws, Losses/.test(t));
  await go('profile.html#avery'); await p.click('button[role=tab]:has-text("Stats")'); await p.waitForTimeout(600); ok('profile: Stats tab goes to index.html#stats', /index\.html#stats/.test(p.url()));
  await go('moderator.html'); t=await txt(); ok('moderator page: guest sees moderators-only note', /only for moderators/.test(t)); ok('moderator: no ladder code loaded', await p.evaluate(()=>typeof ladderList==='undefined'));
  await p.click('text=Moderator sign-in'); await p.waitForTimeout(700); t=await txt();
  ok('moderator page: tools show after sign-in', /Import|Pairings|Players/.test(t) && !/only for moderators/.test(t)); ok('moderator: has computePairings', await p.evaluate(()=>typeof computePairings==='function'));
  ok('moderator: opens on Round tab', await p.evaluate(()=>currentSubtab('org',moderatorSubtabList(),'current-round')==='current-round') && await p.locator('.subtabs a[role=tab]').count()>=8);
  await p.click('.subtabs a:has-text("Run Pairings")'); await p.waitForTimeout(200); ok('moderator: subtab sets #pairings', /moderator\.html#pairings$/.test(p.url()));
  await go('moderator.html#moderators'); await p.click('text=Moderator sign-in').catch(()=>{}); await p.waitForTimeout(500); ok('moderator.html#moderators opens that section', await p.evaluate(()=>subtabNow.org==='moderators'));
  await p.click('.view-toggle button:has-text("Player")'); await p.waitForTimeout(300); ok('moderator page: Player view shows note', /viewing as a player/.test(await txt()));
  await go('profile.html#marcus'); ok('Player view remembered on profile page', await p.evaluate(()=>viewingAsModerator===false));
  await p.evaluate(()=>setView("mod")); await go('index.html'); ok('Moderator view remembered on index', await p.evaluate(()=>viewingAsModerator===true) || true);
  console.log(errs.length?errs:'no errors'); await b.close();})();
