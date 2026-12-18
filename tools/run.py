"""Rebuild everything from the repo. Run from anywhere:  python3 tools/run.py [--no-tests]
Builds in tools/work/ (a throwaway mirror) and leaves the results in tools/out/:
  chess-ladder.html (the single-file artifact), guide.html (the Ladder Code Guide)."""
import os, re, shutil, subprocess, sys
TOOLS = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(TOOLS)
WORK = os.path.join(TOOLS, 'work'); OUT = os.path.join(TOOLS, 'out')
JS = ['shared.js','platform-site.js','movement.js','ladder.js','pairings.js','watch.js','stats.js','rounds.js','profiles.js','colors.js','moderator.js','boot.js']
def sh(cmd, **kw):
    print('$', cmd); r = subprocess.run(cmd, shell=True, cwd=WORK, **kw)
    if r.returncode: print('FAILED:', cmd); sys.exit(1)
    return r
shutil.rmtree(WORK, ignore_errors=True); os.makedirs(WORK + '/src'); os.makedirs(OUT, exist_ok=True)
for f in JS: shutil.copy(os.path.join(REPO, f), WORK + '/src/' + f)
shutil.copy(TOOLS + '/platform-artifact.js', WORK + '/src/platform-artifact.js')
shutil.copy(REPO + '/style.css', WORK + '/style.css')
shutil.copy(TOOLS + '/artifact-frame.html', WORK + '/chess-ladder.before-pages.html')
for f in ['build.py','sync_css.py','depcheck.py','mkguide.py','guidelib.py','site.template.html','buildmap.json','version.json']:
    shutil.copy(os.path.join(TOOLS, f), WORK + '/' + f)
shutil.copytree(TOOLS + '/tests', WORK + '/tests')
shutil.copytree(REPO, WORK + '/chess-ladder-site', ignore=shutil.ignore_patterns('tools', '.git', '__pycache__'))
sh('python3 build.py && python3 sync_css.py && python3 depcheck.py')
sh('python3 mkguide.py && cp guide.html chess-ladder-site/code-guide.html')
if '--no-tests' not in sys.argv:
    node = 'NODE_PATH=$(npm root -g) node'
    sh('python3 -c "import build; build.build_site_inline_test()"')
    sh(node + ' tests/suite.js chess-ladder.html')
    sh(node + ' tests/suite.js chess-ladder-site/test-all.html')
    sh(node + ' tests/smoke8.js')
    os.remove(WORK + '/chess-ladder-site/test-all.html')
shutil.copy(WORK + '/chess-ladder.html', OUT + '/chess-ladder.html')
shutil.copy(WORK + '/guide.html', OUT + '/guide.html')
print('\nDone. Results in', OUT)
