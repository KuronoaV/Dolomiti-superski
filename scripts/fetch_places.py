"""Download the places of Overture Maps and the places to stay of the South Tyrol tourist record (Open Data Hub) for the map area.

usage: fetch_places.py RELEASE OUTDIR     (for example 2026-12-16.0; needs pyarrow; reads only the parts of the files that cover the area)
"""
import io, json, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import pyarrow.parquet as pq
from region import BBOX

RELEASE, OUT = sys.argv[1:3]
B = "https://overturemaps-us-west-2.s3.amazonaws.com/"; W, S, E, N = BBOX
LTS = "https://tourism.opendatahub.com/v1/Accommodation?pagesize=500&active=true&latitude=46.60&longitude=11.95&radius=60000&fields=Id,Shortname,GpsInfo,LicenseInfo.License,AccoTypeId,AccoDetail.de.Name,AccoDetail.it.Name,AccoDetail.it.Street,AccoDetail.it.City&pagenumber="


def rng(u,a,b):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':f'bytes={a}-{b}'}),timeout=60).read()
        except Exception as e: err=e
    raise err
class F(io.RawIOBase):
    def __init__(s,u,n): s.u,s.n,s.p=u,n,0; s.t0=n-min(n,3_000_000); s.tail=rng(u,s.t0,n-1)
    def seekable(s):return True
    def readable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.n+o; return s.p
    def read(s,k=-1):
        if k<0:k=s.n-s.p
        if k==0:return b''
        a=s.p; d=s.tail[a-s.t0:a-s.t0+k] if a>=s.t0 else rng(s.u,a,min(a+k,s.n)-1); s.p+=len(d); return d
    def readinto(s,b): d=s.read(len(b)); b[:len(d)]=d; return len(d)
def one(l):
    key,n=l.split('\t'); f=F(B+key,int(n)); q=pq.ParquetFile(f,pre_buffer=True); m=q.metadata
    ix={m.schema.column(i).path:i for i in range(m.num_columns)}; hit=[]
    for g in range(m.num_row_groups):
        r=m.row_group(g); s=lambda c:r.column(ix[c]).statistics
        a,b,c,d=s('bbox.xmin'),s('bbox.xmax'),s('bbox.ymin'),s('bbox.ymax')
        if a.min<=E and b.max>=W and c.min<=N and d.max>=S: hit.append(g)
    rows=[]
    names=set(q.schema_arrow.names); cols=[c for c in['names','categories','taxonomy','basic_category','confidence','websites','addresses','sources','bbox','operating_status'] if c in names]
    for g in hit:
        for x in q.read_row_group(g,columns=cols).to_pylist():
            b=x['bbox']
            if W<=b['xmin']<=E and S<=b['ymin']<=N: rows.append(x)
    return key[-30:],m.num_row_groups,len(hit),rows,sorted(names)

listing = urllib.request.urlopen(f"{B}?list-type=2&prefix=release/{RELEASE}/theme=places/type=place/", timeout=60).read().decode()
files = [f"{k}\t{n}" for k, n in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", listing)]
page = lambda n: json.load(urllib.request.urlopen(LTS + str(n), timeout=60))
with ThreadPoolExecutor(6) as ex:
    places = [x for r in ex.map(one, files) for x in r[3]]; first = page(1)
    stays = first["Items"] + [x for r in ex.map(page, range(2, first["TotalPages"] + 1)) for x in r["Items"]]
json.dump(places, open(f"{OUT}/overture.json", "w"), ensure_ascii=False); json.dump(stays, open(f"{OUT}/lts.json", "w"), ensure_ascii=False); print(len(places), "places,", len(stays), "places to stay")
