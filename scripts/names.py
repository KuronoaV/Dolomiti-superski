"""Names of lifts and runs in ski.json, the last step of build_graph.py: nothing but names is touched here.

n: the name that is shown. nm: other names, all of them found by the search (docs/js/search.js):
  it        the Italian name; the Italian app shows it as the title, so it must be a real one
  official  title of the official record, where it says something new
  s1, s2 ...  only for the search, not worth a line on the page: official titles in the other languages, the same name with another number sign, names given up
  others    names from OpenStreetMap; x: the name there where the official one is shown
"""
import difflib, re, unicodedata
import corrections as fix

KIND = {"lift", "impianto", "seggiovia", "funivia", "cabinovia", "skilift", "piste", "pista", "slope", "run"}  # words the search leaves out
LINK = KIND | {"di", "a", "n", "the", "collegamento", "raccordo", "connection", "conntection", "connecting", "verbindung", "verbindungspiste", "skiweg", "sciovia"}
ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4"}
LONG = 45, 35, 35, 35  # longer titles (Italian, German, English, short) describe the way, nobody types them


def fold(s):
    """As in search.js: no accents, no separators, San = St."""
    s = "".join(c for c in unicodedata.normalize("NFD", s or "") if not "\u0300" <= c <= "\u036f").lower().replace("ß", "ss")
    return re.sub(r"\b(sankt|sanct|santa|santo|sant|san|st)\b(?= .)", "s", re.sub(r"[^a-z0-9]+", " ", s).strip())


plain = lambda s: re.sub(r"([aou])e", r"\1", fold(s))  # Laerchen = Lärchen
count = lambda s: " ".join(ROMAN.get(w, w) for w in plain(s).split())  # Comici 1 = Comici I
bare = lambda s: re.sub(r"\s*\b\d+\b", "", count(s))
anyhow = lambda s: sorted(fold(s).split())  # Sanon - Leo Demetz = Leo Demetz - Sanon


def slip(a, b):
    """The same name written a little differently (Paprica, Paprika): good for the search, not worth a line."""
    a, b = count(a).split(), count(b).split()
    near = lambda v, w: v == w or not (v + w).isdigit() and (max(len(v), len(w)) < 4 or len(v) == len(w) and sum(c != d for c, d in zip(v, w)) < 2 or difflib.SequenceMatcher(None, v, w).ratio() > 0.8)
    return len(a) == len(b) and all(map(near, a, b))


def found(title, names, ref=""):
    """Does the search find it without help? Every word begins a word of one and the same name, or is the number."""
    words = [w for w in plain(title).split() if w not in KIND]
    return any(all(f" {plain(k)}".find(" " + w) >= 0 or w == fold(ref).lstrip("0") for w in words) for k in names)


def tidy(title):
    title = re.sub(r"[_:]|(?<=[a-z]{3})(?=\d)", " ", title.replace("`", "'").replace("´", "'"))
    title = re.sub(r"\s*-\s+|\s+[-–]\s*", " - ", " ".join(title.split()))
    return re.sub(r"\bM\.\s?(?=Elmo)", "Monte ", title).strip(" .")


def finish(items, titles, exact, report):
    """items: lifts or runs as they are written; titles: official id -> [it, de, en, short]; exact: keep the short title also when its words are in the name."""
    taken = [(x["area"], anyhow(x["n"]), x["ref"], x.get("off")) for x in items if x["n"]]
    umlaut = {plain(w): w for x in items for w in re.findall(r"\w+", x["n"]) if re.search("[äöüÄÖÜ]", w)}
    for x in items:
        nm, n, ref, off = x.pop("nm", {}), x["n"].replace("`", "'"), x["ref"], titles.get(x.get("off"), [])
        if not n:
            continue  # stretches without a name: that of a street or a number is of no use there
        given_up = []
        if n in fix.NAMES:
            fix.used.add(n); n, old = fix.NAMES[n]; nm = {k: v for k, v in nm.items() if k not in ("it", "de")}
            if old: given_up = [old]
        n = n[0].upper() + n[1:]
        for k in ("it", "de"):  # "13 - Elmo Versciaco": the number is written beside the name anyway
            if ref and k in nm: nm[k] = re.sub(rf"^{re.escape(ref)}\s*-?\s*(?=[^\W\d_])", "", nm[k])
        if n in fix.ITALIAN:
            fix.used.add(n); nm.pop("it", None)
            if fix.ITALIAN[n]: nm["it"] = fix.ITALIAN[n]
            else: nm.pop("de", None)
        fresh, lang = [], {}
        for i, raw in enumerate(off):
            t = re.sub(r"\w+", lambda m: umlaut.get(plain(m[0]), m[0]) if re.search("[aou]e", m[0], re.I) else m[0], tidy(raw))
            own = [n, *nm.values(), *given_up, *fresh]
            if not t or len(t) > LONG[i] or any(plain(t) == plain(k) for k in own):
                continue
            if any(a == x["area"] and k == anyhow(t) and o != x.get("off") and r != ref for a, k, r, o in taken):
                report["official title is the name of another one, left out"].append((n, ref, x["area"], t)); continue
            same = [k for k in own if bare(k) == bare(t)]
            if re.search(r"\d", count(t)) and same and all(re.search(r"\d", count(k)) and count(k) != count(t) for k in same):
                report["official title with another number, left out"].append((n, ref, x["area"], t)); continue  # "Sanon 2" for Sanon 1
            words = " ".join(w for w in fold(t).split() if w not in LINK)
            if any(slip(t, k) for k in fresh) or words != fold(t) and any(slip(words, k) for k in own) or (found(t, own, ref) or found(words, own, ref)) and not (exact and raw == off[3]):
                continue
            fresh.append(t); lang[t] = i
        new = [t for t in fresh if not any(bare(t) == bare(k) or slip(t, k) for k in [n, *nm.values()]) and ("it" not in nm or lang[t] == 0)]
        if new: nm["official"] = new[0]
        for k, t in enumerate([t for t in fresh if t not in new[:1]] + given_up, 1): nm[f"s{k}"] = t
        seen = {fold(n), fold(ref), re.sub(r"^(seggiovia|cabinovia|funivia|funicolare|standseilbahn|skilift|manovia|tappeto|telemix) (?=.)", "", fold(n))}  # net.js shows it without the kind of lift
        for k in sorted(nm, key=lambda k: (k != "it", bool(re.fullmatch(r"s\d", k)))):  # the same once more, for the search and for the page
            f = fold(nm[k])
            if f in seen: del nm[k]
            seen.add(f)
        x["n"] = n
        if nm: x["nm"] = nm
