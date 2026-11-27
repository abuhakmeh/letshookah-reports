import openpyxl,sys,json,re
wb=openpyxl.load_workbook(sys.argv[1],data_only=True,read_only=True)
def canon(h):
    if h is None: return None
    h=str(h).strip().lower()
    m={'retail':'RET','horeca':'HOR','nad al hamar':'NAH','whole sales (nah)':'NAH','ramba':'RAM','e-commerce':'ECM',
       'baniyas supermarket':'BAN','rent':'RNT','support function':'SUP','1001':'SUP','air shipment':'AIR',
       'market abu dhabi mina-1':'MAD','banana store':'BNS','qsr':'BNS','ripe organic':'RIP','agrinv':'AGR'}
    return m.get(h)
def sheet(name):
    ws=wb[name]; rows=list(ws.iter_rows(min_row=1,max_row=ws.max_row,values_only=True))
    hdr=rows[2]; cols={}
    for i,h in enumerate(hdr):
        k=canon(h)
        if k and k not in cols: cols[k]=i
    out={}; names={}; groups={}
    for r in rows[3:]:
        if len(r)<3: continue
        code=r[1]
        if code is None: continue
        code=str(code).strip()
        if code in ('Account',): continue
        if not re.match(r'^(\d{6}|Service Income|Dividend Income|SFA|CT)$',code): continue
        names[code]=r[2]
        g=None
        for gi in (18,10):
            if len(r)>gi and isinstance(r[gi],str) and not r[gi].startswith('#'): g=r[gi]; break
        groups[code]=g
        for k,i in cols.items():
            v=r[i] if i<len(r) else None
            if isinstance(v,(int,float)) and abs(v)>0.004:
                out.setdefault(k,{})[code]=round(float(v),2)
    return dict(cols=list(cols),values=out,names=names,groups=groups)
sets={
 'A-2026-10':['NRTC Month-26','MIRAK Month-26','Food Holding Month-26 PL'],
 'A-2026-09':['NRTC Last Month','MIRAK Last Month','Food holding PL Last Month'],
 'B-2026-10':['NRTC Month Budget','MIRAK Month Budget','Food Holding Budget Month-26 PL'],
 'E-2026-10':['NRTC Estimation-25','MIRAK Estimation-25','Food Holding Estimation-25 PL'],
 'F-2026-10':['NRTC FY Forecast','Mirak FY Forecast','Food holding PL Forecast'],
 'A-2025-10':['NRTC Month 2025','Mirak Month 2025','Food Holding PL Month-25'],
}
res={}
for k,(n,m,f) in sets.items():
    res[k]={'NRTC':sheet(n),'MIRAK':sheet(m),'FH':sheet(f)}
# monthly FH history by division
hist={}
for sn,dk in [('FH Retail','RET'),('FH Horeca','HOR'),('FH NAH','NAH'),('FH Ramba','RAM'),('FH Banana','BNS'),('FH Air Shipment','AIR'),('FH MarketAbuDhabiM1','MAD'),('FH E-Commerce','ECM'),('FH Baniyas','BAN'),('FH Rent','RNT'),('FH Supp.Fun','SUP'),('FH Company','__TOTAL')]:
    ws=wb[sn]
    for r in ws.iter_rows(min_row=4,values_only=True):
        if len(r)<15 or r[1] is None: continue
        code=str(r[1]).strip()
        if not re.match(r'^(\d{6}|Service Income|Dividend Income|SFA|CT)$',code): continue
        for mi in range(12):
            v=r[3+mi]
            if isinstance(v,(int,float)) and abs(v)>0.004:
                hist.setdefault(f'{mi+1:02d}',{}).setdefault(dk,{})[code]=round(float(v),2)
res['HIST2026']=hist
json.dump(res,open(sys.argv[2],'w'))
print('ok')
