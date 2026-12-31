"""Build docs/data/eat.json (what to expect, price, guide awards) and add all places to eat to docs/data/pois.json.

usage: build_eat.py PLACES.json TEXTDIR CHECK.json DEMDIR SKI.json POIS.json OUTDIR

PLACES: every named place to eat in the region from OpenStreetMap (ODbL) and the South Tyrol tourist record (LTS via the
Open Data Hub, CC0). TEXTDIR/*.jsonl: short descriptions in our own words, written from each place's own website or the
page of its tourist board, with price level and source; awards.jsonl: published guide awards. CHECK: corrections made
when the texts were compared with their sources. Unknown stays unknown: nothing here is guessed.
"""
import collections, glob, json, math, os, re, sys, unicodedata
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree
from geo import Dem, dist, xy
from region import FAR

PLACES, TEXTS, CHECK, DEMDIR, SKI, POIS, OUT = sys.argv[1:8]
fold = lambda s: re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower()).strip()
GENERIC = re.compile(r"\b(rifugio|baita|malga|ristorante|restaurant|pizzeria|bar|hutte|huette|alm|berggasthaus|gasthof|gasthaus|hotel|cafe|utia|ucia|pub|chalet|osteria|albergo|berggasthof|schutzhutte|skihutte|the|la|il|al|da|di|de)\b")
core = lambda s: GENERIC.sub(" ", fold(s)).split()

places = [p for p in json.load(open(PLACES)) if p["n"]]
text = {}
for f in sorted(glob.glob(f"{TEXTS}/[bw]*.jsonl")):
    for row in filter(None, map(str.strip, open(f))):
        r = json.loads(row); text[r["id"]] = r
awards = [json.loads(r) for r in open(f"{TEXTS}/awards.jsonl") if r.strip()]
drop_award = set()
for w in json.load(open(CHECK))["wrong"]:
    fix = w["fix"].strip()
    if fix.startswith("{"):
        text[w["id"]] = json.loads(fix[: fix.rindex("}") + 1])
    elif "remove price" in fix:
        text[w["id"]].pop("price", None)
    elif "remove award" in fix:
        drop_award.add(w["id"].split(" (")[0])

# awards that are published and can be tied to a place; a listing without a value says nothing
GUIDE = {("Michelin", "star"): "mi", ("Michelin", "bib"): "bib", ("Michelin", "other"): "green", ("Gault&Millau", "toques"): "gm", ("Gambero Rosso", "forks"): "gr",
         ("Slow Food Osterie d'Italia", "snail"): "sf", ("L'Espresso", "other"): "es", ("Südtiroler Gasthaus", "other"): "sg", ("Sciare con gusto / A taste for skiing", "programme"): "cg"}
RATED = {"mi", "bib", "green", "gm", "gr", "sf", "es"}
won = collections.defaultdict(list)
for a in awards:
    code = GUIDE.get((a["guide"], a["kind"]))
    if not code or a["name"] in drop_award and code == "bib":
        continue
    for i in a.get("ids") or []:
        won[i].append([code, int(float(a["value"])) if a.get("value") else 0, a.get("year") or 0, a["url"]])

ALPINE = {"Schutzhütte", "Skihütte", "Alm", "Jausenstation", "Berggasthof"}
FARM = {"Buschenschank", "Törggele Lokale", "Hofschank", "Hofschänke"}


def map_kind(p):
    if p["kind"].startswith("hut"): return "hut"
    if p["kind"] in ("bar", "pub"): return "bar"
    if p["kind"] == "official" and ALPINE & set(p["cat"]): return "hut"
    return "food"


def type_of(p, t):
    if t.get("type"): return t["type"]
    c, cu = set(p["cat"]), p["tags"].get("cuisine", "")
    if p["kind"].startswith("hut"): return "hut"
    if p["kind"] == "official":
        if ALPINE & c: return "hut"
        if FARM & c: return "farm"
        if "Pizzeria" in c: return "pizzeria"
        if "Eisdiele" in c and "Restaurant" not in c: return "ice"
        if c and c <= {"Bar / Café / Bistro", "Vinothek / Weinhaus / Taverne", "Pub / Disco"}: return "bar"
        if "Schnellimbiss" in c and "Restaurant" not in c: return "snack"
        return "restaurant"
    if p["kind"] in ("bar", "pub"): return "bar"
    if "ice_cream" in cu: return "ice"
    if p["kind"] == "fast_food": return "snack"
    if "pizza" in cu: return "pizzeria"
    return "cafe" if p["kind"] == "cafe" else "restaurant"


CUISINE = {"pizza", "regional", "italian", "local", "burger", "coffee_shop", "tyrolean", "ice_cream", "kebab", "mountain", "steak_house", "asian", "chinese", "sushi", "japanese", "cake", "sandwich", "barbecue", "grill", "fish", "seafood", "mediterranean", "international", "indian", "austrian", "ladin", "vegetarian", "pasta", "mexican", "american", "breakfast", "wine"}


# Say what to expect, not how good it is: quality is only what a guide has published. (words to drop, what is left)
PRAISE = [(re.compile(a), b) for a, b in [
    (r"altoatesina curata", "altoatesina"), (r"cucina curata alpina", "cucina alpina"), (r"cucina curata con pesce", "cucina con pesce"), (r"vini di pregio, menù", "vini e menù"),
    (r"altoatesina di alto livello, con", "altoatesina con"), (r"Stella, curato e accogliente, con", "Stella, con"), (r"^Cucina raffinata in un", "Ristorante in un"), (r" lievitazione, con farine e ingredienti selezionati", " lievitazione"),
    (r"sudtirolesi curati", "sudtirolesi"), (r"macinazioni e ingredienti scelti", "macinazioni"), (r"cucina curata, bar", "bar"), (r"cantina curata", "cantina di vini"), (r"vini di qualità", "vini"),
    (r"^Autentica baita", "Baita"), (r"moderno ed elegante", "moderno"), (r"tradizionale, calda ospitalità e panorami", "tradizionale e panorami"), (r"piatti preparati con cura", "altri piatti"),
    (r"^Malga arredata con cura, con stube e tavole decorate.*", "Malga con stube rivestite in legno e tavole decorate."), (r"semplice e curato", "semplice"), (r"semplice e genuina", "semplice"),
    (r"sudtirolese curata", "sudtirolese"), (r"cucina curata, legata", "cucina legata"), (r"da ristorante curato", "da ristorante"), (r"genuina e senza fretta", "senza fretta"), (r"luminosa ed elegante", "luminosa"),
    (r"Ristorante con cucina curata all", "Ristorante all"), (r"cucina curata", "cucina"), (r"piatti ricercati", "piatti più elaborati"), (r"informale e raffinata", "informale e gourmet"),
    (r"fine wines", "wines"), (r"more refined dishes", "more elaborate dishes"), (r"careful, slow-cooked", "slow-cooked"), (r", a warm and refined room with", ", with"), (r"^Refined cooking in a", "Restaurant in a"),
    (r"^Refined South", "South"), (r" dough with carefully chosen ingredients", " dough"), (r"millings and carefully chosen ingredients", "millings"), (r"careful cooking, bar", "bar"), (r"quality wines", "wines"),
    (r"carefully prepared food", "food"), (r"Modern, elegant bistro", "Modern bistro"), (r"cooking, warm hospitality and", "cooking and"), (r"carefully prepared dishes", "other dishes"),
    (r"^A carefully furnished alpine farm hut with cosy wood-panelled rooms and decorated tables.*", "Alpine farm hut with wood-panelled rooms and decorated tables."), (r"Simple, well-kept restaurant", "Simple restaurant"),
    (r"simple, wholesome cooking", "simple cooking"), (r"careful cooking and wines", "food and wines"), (r"honest, unhurried", "unhurried"), (r"Bright, elegant", "Bright"), (r"a refined restaurant menu", "a restaurant menu"),
    (r"^Restaurant with refined cooking inside", "Restaurant inside"), (r"refined (?=South|cooking)", ""), ]]


def plain(text):
    for a, b in PRAISE:
        text = a.sub(b, text)
    return text[0].upper() + text[1:]


def details(p, t):
    """The published record of one place: short keys, nothing without a source."""
    r = {"t": type_of(p, t)}
    if t.get("it") and t.get("en"): r["it"], r["en"] = plain(t["it"]), plain(t["en"])
    f = list(dict.fromkeys(t.get("f") or []))
    if p["tags"].get("outdoor_seating") in ("yes", "terrace") and "terrace" not in f: f.append("terrace")
    if p["tags"].get("diet:vegetarian") in ("yes", "only") and "veg" not in f: f.append("veg")
    if p["tags"].get("self_service") in ("yes", "only") and "self" not in f: f.append("self")
    if f: r["f"] = f
    if "it" not in r:
        c = [x.strip() for x in p["tags"].get("cuisine", "").split(";")]
        c = [x for x in c if x in CUISINE][:3]
        if c: r["c"] = c
    if t.get("win") in ("open", "closed"): r["w"] = t["win"]
    pr = t.get("price")
    if pr and not (pr.get("year") and pr["year"] < 2024):
        lvl, main = pr["lvl"], pr.get("main")
        if main:
            mid = sum(main) / 2
            by_rule = 1 if mid < 15 else 2 if mid <= 25 else 3
            if by_rule != lvl and min(abs(mid - 15), abs(mid - 25)) > 1: lvl = by_rule
        r["p"] = lvl
        if main: r["pr"] = [round(x) for x in main]
        if pr.get("year"): r["py"] = pr["year"]
        if str(pr.get("src", "")).startswith("https"): r["ps"] = pr["src"]
    if t.get("src"): r["u"] = re.sub(r"^http:", "https:", t["src"])
    return r


def line(flat):
    x = y = 0; pts = []
    for i in range(0, len(flat), 2):
        x += flat[i]; y += flat[i + 1]; pts.append(xy(x / 1e5, y / 1e5))
    return LineString(pts)


ski = json.load(open(SKI))
ptree = STRtree([line(e[7]) for e in ski["edges"] if not e[6] & 2])
stations = [((ski["nodes"][n][0] / 1e5, ski["nodes"][n][1] / 1e5), l["area"]) for l in ski["lifts"] for n in (l["a"], l["b"])]
stree = STRtree([Point(xy(*s[0])) for s in stations])
dem = Dem(DEMDIR)


def near(p):
    pt = Point(xy(*p)); return min(ptree.geometries[ptree.nearest(pt)].distance(pt), dist(p, stations[stree.nearest(pt)][0]))


# the same place under several numbers: same name close by, or same website close by. The record with the description stays.
site = lambda i: re.sub(r"^https?://(www\.)?|/.*$", "", (text.get(i) or {}).get("src", "")).lower()
SHARED = {"valgardena.it", "seiseralm.it", "suedtirol.info", "kronplatz.com", "altabadia.org", "dreizinnen.com", "arabba.it", "fassa.com", "visitfiemme.it", "cortina.dolomiti.org", "obereggen.com", "eggental.com", "sanmartino.com", "gitschberg-jochtal.com", "brixen.org", "plose.org", "bruneck.com", "sanvigilio.com", "olang.com", "5torri.it", "damabianca.com"}
rank = lambda p: (bool(won.get(p["id"])), "it" in text.get(p["id"], {}), bool((text.get(p["id"]) or {}).get("price")), p["id"][0] in "nw")
groups = []
grid = collections.defaultdict(list)
for p in sorted(places, key=rank, reverse=True):
    a, cell = core(p["n"]), (int(p["p"][0] * 400), int(p["p"][1] * 600))
    hit = None
    for g in (g for dx in (-1, 0, 1) for dy in (-1, 0, 1) for g in grid[(cell[0] + dx, cell[1] + dy)]):
        q = g[0]; m = dist(p["p"], q["p"]); b = core(q["n"])
        same = fold(p["n"]) == fold(q["n"]) or (a and b and (set(a) <= set(b) or set(b) <= set(a)))
        s = site(p["id"])
        if (same and m < 160) or (s and s == site(q["id"]) and s not in SHARED and m < 100):
            hit = g; break
    if hit: hit.append(p)
    else:
        g = [p]; groups.append(g); grid[cell].append(g)

pois = [o for o in json.load(open(POIS)) if not o.pop("x", 0)]  # x marks places added here by an earlier run
for o in pois: o.pop("e", None); o.pop("star", None)
old = collections.defaultdict(list)
for i, o in enumerate(pois):
    if o["k"] in ("hut", "food", "bar"): old[(int(o["p"][0] * 400), int(o["p"][1] * 600))].append(i)
out, stats, taken = [], collections.Counter(), set()
for g in groups:
    best = g[0]; cell = (int(best["p"][0] * 400), int(best["p"][1] * 600)); found = None
    for p in g:
        for i in (i for dx in (-1, 0, 1) for dy in (-1, 0, 1) for i in old[(cell[0] + dx, cell[1] + dy)]):
            o = pois[i]; m = dist(p["p"], o["p"]); a, b = core(p["n"]), core(o["n"])
            if i not in taken and (m < 12 and (fold(p["n"]) == fold(o["n"]) or set(a) & set(b)) or m < 160 and (fold(p["n"]) == fold(o["n"]) or a and b and (set(a) <= set(b) or set(b) <= set(a)))):
                found = i; break
        if found is not None: break
    t = next((text[p["id"]] for p in g if "it" in text.get(p["id"], {})), {})
    skip = next((text[p["id"]]["skip"] for p in g if text.get(p["id"], {}).get("skip")), None)
    a = []
    for p in g:
        for x in won.get(p["id"], []):
            if x[:3] not in [y[:3] for y in a]: a.append(x)
    if skip and not t and not a and found is None:
        stats["left out: " + skip[:40]] += 1; continue
    r = details(best, t)
    for p in g[1:]:  # facts another record of the same place knows
        for k, v in details(p, {}).items():
            if k in ("f", "c") and "it" not in r: r.setdefault(k, v)
    if a: r["a"] = sorted(a, key=lambda x: ["mi", "green", "bib", "gm", "es", "gr", "sf", "sg", "cg"].index(x[0]))
    if skip and re.search(r"clos|chius|geschl", skip, re.I) and not t: r["w"] = "closed"
    if found is None:
        d = round(near(best["p"]))
        o = {"k": map_kind(best), "n": best["n"], "p": best["p"], "z": round(dem(*best["p"])), "a": best["area"] if d <= FAR else "other", "d": d, "x": 1}
        pois.append(o); stats["added"] += 1
    else:
        o = pois[found]; taken.add(found); stats["already on the map"] += 1
    o["e"] = len(out); out.append(r)
    if any(x[0] in RATED for x in a): o["star"] = 1
for i, o in enumerate(pois):  # huts mapped only as such
    if o["k"] in ("hut", "food", "bar") and "e" not in o: stats["map data only"] += 1

urls = {}
for r in out:  # sources are repeated often: keep each one once
    for x in r.get("a", []): x[3] = urls.setdefault(x[3], len(urls))
# the German texts were written from the Italian ones and are kept by them: fix_places.py puts them back
old = json.load(open(f"{OUT}/eat.json")) if os.path.exists(f"{OUT}/eat.json") else {"places": []}
german = {**{r["it"]: r["de"] for r in old["places"] if "de" in r}, **old.get("de", {})}
json.dump({"checked": "2026-12-28", "urls": list(urls), "places": out, "de": german}, open(f"{OUT}/eat.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(pois, open(f"{OUT}/pois.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(dict(stats)); print("records", len(out), "| with text", sum("it" in r for r in out), "| price", sum("p" in r for r in out), "| awards", sum(any(x[0] in RATED for x in r.get("a", [])) for r in out), "| types", collections.Counter(r["t"] for r in out))
