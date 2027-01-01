"""Railway bridges of the real lines that stand where the map's canals and streams really cross (1 Jan 2027: 8 canals ended at the bank of the
railway without any bridge, 4 bridges stood beside their canal). OpenStreetMap has no bridge there, or has it some metres off. Every place was
compared with the satellite picture. Writes www/js/data/real/lines.js; can be run again at any time, after finish.py always:
    python spans.py <www folder>
Check with `node scripts/audit-water.mjs`."""
import json,os,re,sys
# line -> [chainages of the entries to take away], [(middle, length, metres from the rails to the ground)]
FIX={
 'r_punjab':([22240,22271,76505],[(22264,28,4.5),(37614,26,4.5),(76519,26,4.5)]),
 'r_gangetic':([77335,94302],[(40391,26,4.5),(53419,26,4.5),(77347,94,8),(94311,26,4.5),(103991,26,4.5),(105466,26,4.5)]),
 'r_konkan':([],[(94497,52,9)]),
 'r_tirhut':([81600,93525],[(81603,48,4.5),(90931,28,4.5),(93553,48,5)]),
}
p=os.path.join(sys.argv[1],'js/data/real/lines.js'); s=open(p,encoding='utf8',newline='').read()
for line,(out,new) in FIX.items():
    m=re.search(r'"%s": (\{.*\})(,?)\r?$'%line,s,re.M); o=json.loads(m[1]); B=o['bridges']; was=len(B)
    B=[b for b in B if b['s'] not in out and b['s'] not in [n[0] for n in new]]+[{'s':a,'len':l,'type':'girder','depth':d} for a,l,d in new]; B.sort(key=lambda b:b['s'])
    for a,b in zip(B,B[1:]):
        if not a.get('more') and a['s']+a['len']/2>b['s']-b['len']/2-1: print('too close',line,a,b)
    o['bridges']=B; s=s[:m.start(1)]+json.dumps(o,ensure_ascii=False,separators=(',',':'))+s[m.end(1):]; print(line,was,'->',len(B),'bridges')
open(p,'w',encoding='utf8',newline='').write(s)
