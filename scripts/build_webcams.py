"""Webcams of Dolomiti Superski for the weather page: docs/data/webcams.json.

The records come from the South Tyrol Open Data Hub (source "dss", CC0). Their names are long and mixed, a good many of their
positions are wrong, and some pictures have stood still for days or weeks. So the names are written by hand (webcam_names.json,
after looking at every picture), the area is the one the operator gives, the lifts are those with the same name (by hand where that misleads: "l"), and a camera is left out while its picture is old.
Pictures are shown in the app only from the few hosts in PICTURES: they are small and carry their time or are renewed all day.
All others are a link to the page of the camera.
"""
import collections, concurrent.futures, contextlib, datetime, email.utils, json, pathlib, re, sys, threading, time, unicodedata, urllib.request
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parent.parent
API = 'https://tourism.opendatahub.com/v1/WebcamInfo?source=dss&pagesize=1000&pagenumber=1'
AREAS = {'1': 'cortina', '2': 'kronplatz', '3': 'badia', '4a': 'gardena', '4b': 'gardena', '5a': 'fassa', '5b': 'fassa', '6a': 'arabba', '7': 'dreizinnen', '8a': 'fiemme', '8b': 'fiemme', None: 'fiemme', '9': 'sanmartino', '10': 'pusteria', '11': 'sanpellegrino', '12': 'civetta'}
PICTURES = {'wtvthmb.feratel.com', 'live-image.panomax.com', 'vrealcam.com', 'valdizoldoskiarea.it', 'valfiorentinadolomiti.it', 'webcams.kronplatz.com'}
OLD, LARGE = 3 * 3600, 700_000  # seconds, bytes


ONE = collections.defaultdict(threading.Lock)  # some of the small servers answer only one question at a time


def get(url, again=True):
    try:
        with ONE[urlparse(url).netloc] if 'feratel' not in url and 'panomax' not in url else contextlib.nullcontext(), urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (link check of a ski map)'}), timeout=25) as r:
            body, when = r.read(), r.headers.get('last-modified')
            age = (datetime.datetime.now(datetime.timezone.utc) - email.utils.parsedate_to_datetime(when)).total_seconds() if when else 0
            return r.status == 200, r.headers.get('content-type', ''), len(body), age
    except Exception:
        if not again:
            return False, '', 0, 0
        time.sleep(3)
        return get(url, False)


def fold(s):
    return re.sub(r'[^a-z0-9]+', ' ', ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c))).strip()


def main():
    names = json.loads((ROOT / 'scripts/webcam_names.json').read_text())
    items = {x['Id']: x for x in json.load(urllib.request.urlopen(API, timeout=60))['Items']}
    lifts = json.loads((ROOT / 'docs/data/ski.json').read_text())['lifts']
    plain = {'passo', 'monte', 'pista', 'valle', 'stazione', 'intermedia', 'vetta', 'cima', 'lato', 'racing', 'santa', 'campo', 'scuola', 'malga', 'punta', 'vista', 'arrivo', 'seggiovia', 'seggiovie', 'zinnen', 'sella', 'castellazzo', 'pale', 'martino', 'pecol', 'selva', 'ortisei', 'cristina', 'vigilio', 'cortina', 'duca', 'aosta', 'gardena', 'carezza', 'compatsch', 'uomo', 'zoldo', 'dal', 'verde', 'passo', 'rolle'}
    with concurrent.futures.ThreadPoolExecutor(16) as pool:
        ask = {i: (pool.submit(get, items[i]['Webcamurl'].strip()), pool.submit(get, items[i]['Streamurl'].strip()) if items[i]['Streamurl'] else None) for i in names if i in items and items[i]['Active']}
    out, gone = [], [i for i in names if i not in ask]
    for i, (picture, page) in ask.items():
        x, n, (ok, kind, size, age), (there, *_) = items[i], names[i], picture.result(), page.result() if page else (False, '', 0, 0)
        img, url = x['Webcamurl'].strip(), (x['Streamurl'] or '').strip().replace('http://webtv', 'https://webtv')
        only = not url or re.search(r'\.jpe?g$|\.png$', urlparse(url).path.lower())  # there is no page, the picture is all there is
        if only and 'panodata' in img:  # stills that are renewed now and then only
            gone.append(i); continue
        if (only and (not ok or age > OLD)) or (not only and not there) or not (url or img).startswith('https://'):
            gone.append(i); continue
        cam = {'n': n['it'], **{k: n[k] for k in ('en', 'de') if k in n}, 'a': n.get('area') or AREAS[x['Mapping']['dss'].get('skiarea_rid')], 'u': img if only else url}
        if ok and kind.startswith('image/') and age <= OLD and size <= LARGE and urlparse(img).netloc in PICTURES and not n.get('link'):
            cam['p'] = img
        words = {w for w in fold(n['it']).split() if len(w) > 3} - plain
        near = n['l'] if 'l' in n else sorted({l['off'] for l in lifts if l.get('off') and l['area'] == cam['a'] and l.get('n') and words & {w for w in fold(' '.join([l['n'], *(l.get('nm') or {}).values()])).split() if len(w) > 3}}) if words else []
        if near:
            cam['l'] = near
        out.append(cam)
    out.sort(key=lambda c: (c['a'], 'p' not in c, fold(c['n'])))
    (ROOT / 'docs/data/webcams.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    print(len(out), 'cameras,', sum('p' in c for c in out), 'with a picture,', sum('l' in c for c in out), 'at lifts; left out now:', [names[i]['it'] for i in gone])
    print('hosts of the pictures:', ' '.join(sorted({'https://' + urlparse(c['p']).netloc for c in out if 'p' in c})))


if __name__ == '__main__':
    sys.exit(main())
