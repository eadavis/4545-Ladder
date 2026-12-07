import re,json
bm=json.load(open('buildmap.json'))
def top(f):
    s=open('src/'+f).read()
    return set(re.findall(r'^(?:function\s+(\w+)|var\s+(\w+))',s,re.M)) 
defs={}
for f in set(bm['artifact'])|{'platform-site.js'}:
    for a,b in top(f):
        n=a or b
        defs.setdefault(n,[]).append(f)
dup={n:fs for n,fs in defs.items() if len(fs)>1}
print('defined in several files:',dup)
bad=0
for page,files in bm['site'].items():
    loaded=set(files)
    for f in files:
        s=open('src/'+f).read()
        s=re.sub(r'/\*.*?\*/','',s,flags=re.S); s=re.sub(r'//[^\n]*','',s)
        s=re.sub(r'"(?:[^"\\\n]|\\.)*"','""',s)
        for n in set(re.findall(r'\b([A-Za-z_]\w*)\b',s)):
            if n in defs and not (set(defs[n])&loaded):
                # only report if referenced outside TAB registry
                print(page,f,'uses',n,'from',defs[n]); bad+=1
print('missing',bad)
