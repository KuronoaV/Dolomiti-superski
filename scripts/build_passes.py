"""Which lifts does each ski pass cover? Writes docs/data/passes.json.

usage: python3 scripts/build_passes.py docs/data/ski.json docs/data/passes.json

The lists below were read from the operators' own pages, price lists and pass maps for winter 2026/27 (links in each entry).
Lifts are named by the official area number and lift number, as in the Dolomiti Superski records of the Open Data Hub.
`ask`: border lifts where the sources do not agree. The app does not route over them and says "ask at the ticket office".
"""
import json, sys
from collections import defaultdict
from shapes import around, encode, line

SKI, OUT = sys.argv[1:3]
PASSES = [
    dict(id="gardena", en="Val Gardena / Alpe di Siusi", it="Val Gardena / Alpe di Siusi", de="Gröden / Seiser Alm", rids=["4a", "4b"], extra=["5a/151", "5a/152", "5a/153", "5a/154", "5a/156"], ask=["4b/79"],
         url="https://www.valgardena.it/en/winter-holidays-dolomites/ski-passes/"),
    dict(id="badia", en="Alta Badia", it="Alta Badia", de="Alta Badia", rids=["3"], extra=["1/1", "4a/42", "6a/24", "6a/25", "6a/28", "6a/31"], ask=["6a/7"], url="https://www.altabadia.org/en/ski/slopes-of-the-dolomites/ski-pass-rates"),
    dict(id="fassa", en="Val di Fassa / Carezza", it="Val di Fassa / Carezza", de="Val di Fassa / Carezza", rids=["5a", "5b"], extra=["4a/55", "6a/124", "6a/125", "6a/126"], url="https://www.fassa.com/it/cosa-fare/sci-alpino/skipass/prezzi-skipass-val-di-fassa-carezza"),
    dict(id="arabba", en="Arabba / Marmolada", it="Arabba / Marmolada", de="Arabba / Marmolata", rids=["6a"], extra=["3/27", "5a/103"], url="https://www.funiviemarmolada.com/en/what-to-do-in-winter/ski-pass/"),
    dict(id="cortina", en="Cortina d’Ampezzo", it="Cortina d’Ampezzo", de="Cortina d’Ampezzo", rids=["1"], url="https://skipasscortina.com/EN/page17-cortina-winter-prices"),
    dict(id="kronplatz", en="Kronplatz / Plan de Corones", it="Plan de Corones", de="Kronplatz", rids=["2"], url="https://www.kronplatz.com/kronplatz/skirama/allgemein/pistenplan/DS_2026-2027.pdf"),
    dict(id="dreizinnen", en="3 Zinnen Dolomites", it="Tre Cime Dolomiti", de="3 Zinnen Dolomiten", rids=["7"], ask=["2/405"], url="https://www.dreizinnen.com/en/skiing/info-service/giro-delle-cime"),
    dict(id="fiemme", en="Val di Fiemme / Obereggen", it="Val di Fiemme / Obereggen", de="Val di Fiemme / Obereggen", rids=["8a", "8b"], extra=["11/201", "11/202", "11/203", "11/204", "11/205", "11/206", "9/1", "9/2", "9/5", "9/6", "9/7"], url="https://eggental.com/en/sports_outdoor/skiing/skipass"),
    dict(id="lusia", en="Alpe Lusia / San Pellegrino", it="Alpe Lusia / San Pellegrino", de="Alpe Lusia / San Pellegrino", rids=["11"], extra=["8a/44", "8a/45"], url="https://www.alpelusia.it/en/winter/skipass"),
    dict(id="sanmartino", en="San Martino di Castrozza / Passo Rolle", it="San Martino di Castrozza / Passo Rolle", de="San Martino di Castrozza / Passo Rolle", rids=["9"], url="https://www.sanmartino.com/it/cosa-fare/skiarea"),
    dict(id="civetta", en="Civetta", it="Civetta", de="Civetta", rids=["12"], ask=["12/37"], url="https://skicivetta.com/en/skipass/prices"),
    dict(id="brixen", en="Gitschberg Jochtal – Brixen (from 2 days)", it="Rio Pusteria – Bressanone (da 2 giorni)", de="Gitschberg Jochtal – Brixen (ab 2 Tagen)", rids=["10"], extra=["2/501"], url="https://www.plose.org/en/winter-plose/opening-hours-prices.html"),
    dict(id="plose", en="Plose only (1 day)", it="Solo Plose (1 giorno)", de="Nur Plose (1 Tag)", rids=[], names=["Plosebahn", "Schönboden", "Rifugio Cai", "Palmschoß", "Rossalm", "Pfannspitz", "Randötsch"], area="10", day=1, url="https://www.plose.org/en/winter-plose/opening-hours-prices.html"),
    dict(id="jochtal", en="Gitschberg Jochtal only (1 day)", it="Solo Gitschberg Jochtal (1 giorno)", de="Nur Gitschberg Jochtal (1 Tag)", rids=[], refs=["202", "203", "204", "207", "208", "211", "301", "303", "304", "305", "306", "307", "308"], area="10", day=1, url="https://www.gitschberg-jochtal.com/fileadmin/files/PDF/Preise_Gitschberg_Jochtal_-_Brixen_mit_Kombipaesse.pdf"),
    dict(id="silver", en="Valle Silver (5 or 6 days)", it="Valle Silver (5 o 6 giorni)", de="Valle Silver (5 oder 6 Tage)", rids=["5a", "5b", "8a", "8b", "9", "11"], extra=["4a/55", "6a/124", "6a/125", "6a/126"], url="https://www.fassa.com/en/what-to-do/alpine-skiing/skipass/valle-silver-ski-pass-prices"),
    dict(id="carezza", en="Carezza only (1 day)", it="Solo Carezza (1 giorno)", de="Nur Carezza (1 Tag)", rids=["5b"], day=1, url="https://www.carezza.it/en/lift-systems/ski-area/tickets-prices"),
]

ski = json.load(open(SKI))
lifts, pistes, edges = ski["lifts"], ski["pistes"], ski["edges"]
norm = lambda s: str(s or "").lower().lstrip("0")
by_no = defaultdict(list)
for i, l in enumerate(lifts):
    by_no[f"{l['rid']}/{norm(l['ref'])}"].append(i)


def find(keys):
    out = set()
    for k in keys:
        if not by_no[k]:
            print("   no such lift:", k)
        out |= set(by_no[k])
    return out


out_of, into = defaultdict(list), defaultdict(list)
for i, e in enumerate(edges):
    out_of[e[1]].append((e[2], i)); into[e[2]].append((e[1], i))
    if e[6] & 1:
        out_of[e[2]].append((e[1], i)); into[e[1]].append((e[2], i))
for a, b, *_ in ski["links"]:
    for p, q in ((a, b), (b, a)):
        out_of[p].append((q, None)); into[q].append((p, None))


def reach(start, ways):
    seen, todo = set(start), list(start)
    while todo:
        for n, _ in ways[todo.pop()]:
            if n not in seen:
                seen.add(n); todo.append(n)
    return seen


result = []
for p in PASSES:
    rids = set(p["rids"])
    own = {i for i, l in enumerate(lifts) if l["rid"] in rids}
    if "names" in p:
        own = {i for i, l in enumerate(lifts) if l["rid"] == p["area"] and any(l["n"].startswith(n) for n in p["names"])}
    if "refs" in p:
        own = {i for i, l in enumerate(lifts) if l["rid"] == p["area"] and norm(l["ref"]) in p["refs"]}
    ask = find(p.get("ask", []))
    cover = (own | find(p.get("extra", []))) - ask
    # Pistes one can ski again and again with these lifts: from a top station down to a bottom station.
    down = reach({lifts[i]["b"] for i in cover} | {m for i in cover for m in lifts[i].get("mid", [])}, out_of)
    up = reach({lifts[i]["a"] for i in cover} | {m for i in cover for m in lifts[i].get("mid", [])}, into)
    used = {e[0] for e in edges if e[1] in down and e[2] in up}
    mine = {i for i, q in enumerate(pistes) if (q["rid"] in rids) or i in used}
    km = sum(q["len"] for i, q in enumerate(pistes) if i in mine and i in used and not q.get("c") and not q.get("w") and not q.get("f")) / 1000
    shape = around([line(lifts[i]["g"]) for i in cover])
    result.append(dict(id=p["id"], en=p["en"], it=p["it"], de=p["de"], lifts=sorted(cover), pistes=sorted(mine), url=p["url"], shape=encode(shape), **({"ask": sorted(ask)} if ask else {}), **({"day": 1} if p.get("day") else {})))
    print(f"{p['id']:11} {len(cover):3} lifts, {len(mine):4} pistes, {km:4.0f} km mapped", "| ask:", [lifts[i]["n"] for i in ask] if ask else "-")
json.dump(dict(season="2026/27", checked="2026-12-27", passes=result), open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
