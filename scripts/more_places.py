"""Hotels and places to eat that OpenStreetMap does not have, from Overture Maps (Meta, Microsoft, Foursquare: CDLA-Permissive 2.0 / Apache 2.0) and the
South Tyrol tourist record (LTS via the Open Data Hub, CC0). Places to eat are added to pois.json and eat.json, places to stay go to OSMDIR/more.json for build_stays.py.

usage: more_places.py OVERTURE.json LTS.json OSMDIR DEMDIR SKI.json DATADIR     (after fix_places.py; running it twice changes nothing)

The position decides. Compared with OpenStreetMap, records that Meta or Microsoft are sure of lie about 12 metres off, others 500 and more: those are
taken only where the house number of their address is on the map, and then stand there. Of these, names that may be those of a person are left out.
"""
import collections, json, math, os, re, sys, unicodedata
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree
from geo import Dem, xy
from region import FAR

OVERTURE, LTS, DIR, DEMDIR, SKI, DATA = sys.argv[1:7]
fold = lambda s: re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFD", (s or "").lower().replace("ß", "ss")).encode("ascii", "ignore").decode()).strip()
metres = lambda a, b: math.hypot((a[0] - b[0]) * 76500, (a[1] - b[1]) * 111195)
STAY = r"hotel|garni|residence|residenza|casa|cesa|villa|chalet|appartament\w*|apartment\w*|app|b b|bed breakfast|albergo|pension\w*|gasthof|gasthaus|haus|ferienwohnung\w*|lodge|inn|camping|agriturismo|maso|hof|rooms|zimmer|hostel|ostello|locanda|baita|rifugio|resort|suites?|ciasa|affittacamere|hutte|relais|dolomit\w*"
EAT = r"ristorante|restaurant|trattoria|osteria|pizzeria|pizza|bar|caffe|cafe|pub|enoteca|gelateria|pasticceria|konditorei|rifugio|baita|malga|hutte|stube|stuberl|bistro\w*|grill|burger|birreria|wine|vineria|kebab|paninoteca|gasthaus|gasthof|locanda|jausenstation|apres|lounge|self service|ristoro"
KIND = re.compile(rf"\b({STAY}|{EAT}|spa|wellness|the|la|il|lo|le|el|al|alla|da|di|de|del|della|dei|d|e|by|and|snc|srl|s r l|sas|mountain|boutique|alpine|family|canazei|cortina|corvara|selva|ortisei|moena|dolomites?)\b")
core = lambda s: frozenset(KIND.sub(" ", fold(s)).split()) or frozenset(fold(s).split())
WAY = re.compile(r"\b(via|viale|vicolo|streda|strada|str|strasse|weg|piazza|piaz|plaza|platz|localita|loc|frazione|fraz|de|di|del|della|dei|da|la|le|do)\b|strasse\b|str\b")
street = lambda s: WAY.sub(" ", fold(s)).split()
at = lambda x: [x["lon"], x["lat"]] if "lon" in x else [x["center"]["lon"], x["center"]["lat"]]
els = lambda f: [x for x in json.load(open(f"{DIR}/{f}.json"))["elements"] if "tags" in x and ("lon" in x or "center" in x)]

houses = collections.defaultdict(list)
for x in els("address"):
    for n in re.split(r"[;,]", x["tags"]["addr:housenumber"]):
        houses[frozenset(street(x["tags"]["addr:street"])), re.sub(r"[^0-9a-z]", "", n.lower())].append(at(x))
def door(address, p):
    """Where the house number stands, if there is only one like it around."""
    m = re.match(r"^\s*(.*?\D)[\s,]+(\d+\s*/?\s*[a-zA-Z]?)\s*(?:$|[,;])", address or "")
    if not m or not street(m[1]): return None
    found = [q for q in houses.get((frozenset(street(m[1])), re.sub(r"[^0-9a-z]", "", m[2].lower())), []) if metres(p, q) < 6000]
    return found[0] if found and all(metres(found[0], q) < 60 for q in found) else None

def tidy(n):
    n = re.split(r"\s+[-–|]?\s*(?:cin|cir|cipat)\b\s*:?", re.sub(r"\s+", " ", n), flags=re.I)[0].strip(" -–|,")
    n = re.sub(r"\s*-?\s*nuova gestione\b", "", n, flags=re.I)
    n = re.sub(r"\b(?:S\.?n\.?c|S\.?r\.?l|S\.?a\.?s)\b\.?.*$", "", n, flags=re.I).strip(" -–|,.")
    return re.sub(r"(?<![^\W\d_])[^\W\d_a-zà-ÿ]{4,}(?![^\W\d_])", lambda m: m[0].capitalize(), re.sub(r"\*+", "", n)).strip()

class Known:
    """What is there already: the same name within reach, or the same house with a word in common."""
    def __init__(self): self.cells = collections.defaultdict(list)
    def add(self, n, p): self.cells[int(p[0] * 100), int(p[1] * 150)].append((core(n), p))
    def has(self, n, p, reach=450):
        c, x, y = core(n), int(p[0] * 100), int(p[1] * 150)
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for k, q in self.cells[x + i, y + j]:
                    d = metres(p, q)
                    if (d < reach and (c <= k or k <= c)) or (d < 40 and c & k): return True
        return False

pois, eat, ski = json.load(open(f"{DATA}/pois.json")), json.load(open(f"{DATA}/eat.json")), json.load(open(SKI))
stays, eats, out, stats = Known(), Known(), [], collections.Counter()
for x in els("stay"): stays.add(x["tags"]["name"], at(x))
for o in pois:
    if o["k"] in ("food", "bar", "hut"): eats.add(o["n"], o["p"])

for (n, *p), _ in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "place_fixes.json")))["remove"]: eats.add(n, p)  # closed or wrong: they do not come back

for x in json.load(open(LTS)):
    if x["LicenseInfo.License"] != "CC0": continue
    g = next((g for g in x["GpsInfo"] or [] if g["Gpstype"] == "position"), None); n = tidy(x["AccoDetail.it.Name"] or x["AccoDetail.de.Name"] or x["Shortname"] or "")
    if not g or not n: continue
    p = [round(g["Longitude"], 5), round(g["Latitude"], 5)]; a = x.get("AccoDetail.it.Street") or ""; q = door(a, p)
    if q and metres(p, q) > 60: p = q
    if stays.has(n, p, 250): stats["stay known"] += 1; continue
    stays.add(n, p); out.append(dict(n=n, p=p, a=a, c=x.get("AccoDetail.it.City") or "")); stats["stay LTS"] += 1

SURE = {"meta": 0.9, "Microsoft": 0.9}; RANK = {"meta": 0, "Microsoft": 1, "Foursquare": 2}
rows = sorted(json.load(open(OVERTURE)), key=lambda x: (RANK.get(x["sources"][0]["dataset"], 3), -x["confidence"], x["names"]["primary"]))
fresh = []
for x in rows:
    kind, n, src = x["basic_category"], tidy(x["names"]["primary"]), x["sources"][0]["dataset"]
    lodge, food = kind in ("hotel", "private_lodging", "lodging", "bed_and_breakfast", "resort", "apartment"), kind in ("restaurant", "bar", "cafe", "casual_eatery")
    if not (lodge or food) or x["confidence"] < 0.6 or x["operating_status"] == "permanently_closed" or len(n) < 3 or len(n) > 60 or re.search(r"chius[oa]|vendita|closed|geschlossen|funivi|seilbahn|val di fassa$|^parco |^relais & ch.teaux$|minigolf|palaghiaccio|supermerc|noleggio", n, re.I): continue
    kind2 = (x["taxonomy"] or {}).get("primary") or ""; home = (x["addresses"] or [{}])[0]
    if kind == "casual_eatery" and not re.search("ice_cream|gelato|snack|pizza|sandwich|fast_food|burger|food_stand", kind2) or home.get("country") not in ("IT", "AT", None) or re.search(r"\b(pueblo|restaurante)\b", fold(n)): continue
    said = re.search(rf"\b({STAY if lodge else EAT})\b", fold(n))
    if not said and (kind == "resort" or src not in ("meta", "Microsoft") or kind == "private_lodging"): stats["name says nothing"] += 1; continue
    if food and not said and x["confidence"] < 0.95: stats["name says nothing"] += 1; continue
    if food and re.search(r"\b(hotel|garni|residence|apartment\w*|appartament\w*|rooms|camping)\b", fold(n)) and not re.search(rf"\b({EAT})\b", fold(n)): continue
    b, a = x["bbox"], (x["addresses"] or [{}])[0]; p = [round((b["xmin"] + b["xmax"]) / 2, 5), round((b["ymin"] + b["ymax"]) / 2, 5)]
    q = door(a.get("freeform"), p); sure = x["confidence"] >= SURE.get(src, 9)
    if q and (not sure or metres(p, q) > 400): p = [round(c, 5) for c in q]
    elif not sure: stats["place not sure"] += 1; continue
    known = stays if lodge else eats
    if known.has(n, p, 800 if lodge else 450): stats["known"] += 1; continue
    known.add(n, p)
    if lodge: out.append(dict(n=n, p=p, a=a.get("freeform") or "", c=(a.get("locality") or "").title())); stats[f"stay {src}"] += 1
    else: fresh.append((n, p, kind, kind2, src)); stats[f"eat {src}"] += 1
json.dump(out, open(f"{DIR}/more.json", "w"), ensure_ascii=False)

def lines(flats):
    for flat in flats:
        x = y = 0; pts = []
        for i in range(0, len(flat), 2): x += flat[i]; y += flat[i + 1]; pts.append(xy(x / 1e5, y / 1e5))
        yield LineString(pts)
runs, lifts, dem = STRtree(list(lines(e[7] for e in ski["edges"]))), STRtree(list(lines(l["g"] for l in ski["lifts"]))), Dem(DEMDIR)
away = lambda t, q: q.distance(t.geometries[t.nearest(q)])
def type_of(n, kind, kind2):
    n = fold(n)
    if re.search(r"\b(rifugio|baita|malga|hutte)\b", n): return "hut"
    if "pizz" in n or "pizza" in kind2: return "pizzeria"
    if "gelat" in n or "ice_cream" in kind2: return "ice"
    return {"bar": "bar", "cafe": "cafe", "casual_eatery": "snack"}.get(kind, "restaurant")
for n, p, kind, kind2, _ in sorted(fresh):
    q = Point(*xy(*p)); d = round(min(away(runs, q), away(lifts, q)))
    if d > FAR: stats["eat too far"] += 1; continue
    t = type_of(n, kind, kind2)
    if t == "hut": stats["hut"] += 1; continue  # the huts were compared with the lists of the valleys: a second entry would only stand in the wrong place
    z = round(dem(*p))
    pois.append({"k": "bar" if t in ("bar", "cafe") else "food", "n": n, "p": p, "z": z, "a": ski["lifts"][int(lifts.nearest(q))]["area"], "d": d, "x": 1, "e": len(eat["places"])})
    eat["places"].append({"t": t}); stats["eat added"] += 1
for f, v in (("pois", pois), ("eat", eat)): json.dump(v, open(f"{DATA}/{f}.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(dict(stats))
