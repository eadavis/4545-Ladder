"""Edit style.css, then run this: it copies the CSS into chess-ladder.html (the single-file artifact) between the
BEGIN/END markers and into chess-ladder-site/style.css (the GitHub site links to that file)."""
import re,shutil
css=open('style.css').read().rstrip('\n')
h=open('chess-ladder.html').read()
a='/* BEGIN style.css'; b='/* END style.css */'
i=h.index(a); j=h.index(b)
i=h.index('\n',i)+1
h=h[:i]+css+'\n'+h[j:]
open('chess-ladder.html','w').write(h)
shutil.copyfile('style.css','chess-ladder-site/style.css')
print('synced')
