"""Builds seed documents for the P&L system database from raw.json (output of extract_workbook.py)."""
import json,sys,os
raw=json.load(open(sys.argv[1])); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
master=list(raw['A-2026-10']['FH']['names'].keys())
SRC='NRTC_Food_Holding_Division_Month_of_Oct-26_PL_v1.0.xlsx'
def clean(v):
    return {d:{c:x for c,x in acc.items() if c in master} for d,acc in v.items() if any(c in master for c in acc)}
docs=[]
for key,sets in raw.items():
    if key=='HIST2026': continue
    scn,y,m=key.split('-'); per=f'{y}-{m}'
    n=clean(sets['NRTC']['values']); mk=clean(sets['MIRAK']['values']); fh=clean(sets['FH']['values'])
    el={}
    for d,acc in fh.items():
        for c,x in acc.items():
            diff=x-n.get(d,{}).get(c,0)-mk.get(d,{}).get(c,0)
            if abs(diff)>1: el.setdefault(d,{})[c]=round(diff,2)
    for ent,vals in (('NRTC',n),('MIRAK',mk),('ELIM',el)):
        if vals: docs.append((f'{scn}_{per}_{ent}',dict(scenario=scn,period=per,entity=ent,values=vals,status='submitted',source=SRC)))
for mm,divs in raw['HIST2026'].items():
    if mm in ('09','10'): continue
    vals={d:{c:x for c,x in acc.items() if c in master} for d,acc in divs.items() if d!='__TOTAL'}
    if vals: docs.append((f'A_2026-{mm}_FHL',dict(scenario='A',period=f'2026-{mm}',entity='FHL',values=vals,status='submitted',source=SRC)))
for i,d in docs:
    json.dump(d,open(f'{out}/{i}.json','w'),separators=(',',':'))
print(len(docs),[i for i,_ in docs])
