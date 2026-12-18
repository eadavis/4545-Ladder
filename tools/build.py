# Builds the artifact (one file) and the site (index/profile/moderator .html + js files) from src/ and style.css.
import re, os, shutil, json
ART_ORDER=['shared.js','platform-artifact.js','movement.js','ladder.js','pairings.js','watch.js','stats.js','rounds.js','profiles.js','colors.js','moderator.js','boot.js']
SITE_FILES={ # page -> script files after shared.js + platform-site.js
 'index':['movement.js','ladder.js','pairings.js','watch.js','stats.js','rounds.js'],
 'profile':['profiles.js'],
 'moderator':['movement.js','colors.js','moderator.js'],
}
TITLES={'index':'Chess Ladder','profile':'Player Profile - Chess Ladder','moderator':'Moderator Tools - Chess Ladder'}
SITE='chess-ladder-site'
def version(): return json.load(open('version.json'))['artifact']
def rd(f): return open('src/'+f).read()
def build_artifact(frame='chess-ladder.before-pages.html',out='chess-ladder.html'):
    code='/* Chess Ladder: Claude artifact version %d */\nvar PAGE = "all"; /* the artifact is one page with every tab */\n\n'%version()+'\n\n'.join(rd(f) for f in ART_ORDER)
    h=open(frame).read()
    if '/*@@CODE@@*/' in h:  # the clean frame in tools/ marks where the script goes
        open(out,'w').write(h.replace('/*@@CODE@@*/',code)); return
    ms=list(re.finditer(r'<script>(.*?)</script>',h,re.S)); m=max(ms,key=lambda x:len(x.group(1)))
    open(out,'w').write(h[:m.start(1)]+'\n'+code+'\n'+h[m.end(1):])
def site_files(page): return ['shared.js','platform-site.js']+SITE_FILES[page]+['boot.js']
def build_site(outdir=SITE):
    tpl=open('site.template.html').read()
    for page in SITE_FILES:
        scripts=''.join('<script src="%s"></script>\n'%f for f in site_files(page))
        xlsx='<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>\n' if page=='moderator' else ''
        html=tpl.replace('<!doctype html>\n','<!doctype html>\n<!-- Chess Ladder site, built from Claude artifact version %d -->\n'%version(),1).replace('{{TITLE}}',TITLES[page]).replace('{{PAGE}}',page).replace('{{XLSX}}',xlsx).replace('{{SCRIPTS}}',scripts)
        open('%s/%s.html'%(outdir,page),'w').write(html)
    for f in set(sum((site_files(p) for p in SITE_FILES),[])):
        shutil.copy('src/'+f,'%s/%s'%(outdir,f))
    rd_=open(SITE+'/README.md').read(); rd_=re.sub(r'^<!-- Claude artifact version: \d+ -->\n','',rd_)
    open(SITE+'/README.md','w').write('<!-- Claude artifact version: %d -->\n'%version()+rd_)
    json.dump({'artifact':ART_ORDER,'site':{p:site_files(p) for p in SITE_FILES}},open('buildmap.json','w'),indent=1)
if __name__=='__main__':
    build_artifact(); build_site()

def build_site_inline_test(out=SITE+'/test-all.html'):
    """Temporary: the site's every file as one inline script with PAGE="all", so suite.js can test the site's platform code. Delete after use."""
    files=['shared.js','platform-site.js','movement.js','ladder.js','pairings.js','watch.js','stats.js','rounds.js','profiles.js','colors.js','moderator.js','boot.js']
    code='var PAGE = "all";\n'+'\n\n'.join(rd(f) for f in files)
    t=open('site.template.html').read()
    x='<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>\n'
    open(out,'w').write(t.replace('{{TITLE}}','t').replace('{{PAGE}}','all').replace('{{XLSX}}',x).replace('{{SCRIPTS}}','<script>\n'+code+'\n</script>\n'))
