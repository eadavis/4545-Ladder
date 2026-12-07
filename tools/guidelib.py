import re,glob,json
def parse(f):
    L=open('src/'+f).read().split('\n'); out=[]
    for i,l in enumerate(L):
        m=re.match(r'function (\w+)\(([^)]*)\)',l)
        if not m: continue
        j=i-1; com=[]
        if j>=0 and L[j].strip().endswith('*/'):
            while j>=0:
                com.insert(0,L[j]); 
                if L[j].strip().startswith('/*'): break
                j-=1
        else:
            while j>=0 and L[j].strip().startswith('//'): com.insert(0,L[j]); j-=1
        t=' '.join(re.sub(r'^\s*(/\*+|\*+/?|//)\s?|\s*\*/\s*$','',c).strip() for c in com).strip()
        t=re.sub(r'\s+',' ',t)
        # size: until matching close at col 0
        k=i
        if not l.rstrip().endswith('}') or l.count('{')!=l.count('}'):
            k=i+1
            while k<len(L) and not L[k].startswith('}'): k+=1
        out.append(dict(name=m.group(1),args=m.group(2).strip(),doc=t,line=i+1,size=k-i+1))
    return out
