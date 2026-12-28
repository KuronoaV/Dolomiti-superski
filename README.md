# Dolomiti Ski Map

A free ski map for the Sellaronda and all twelve Dolomiti Superski areas, made for the phone in your pocket.
Private and unofficial, not affiliated with Dolomiti Superski. English and Italian, no login, no tracking, works offline.

**Open it: <https://kuronoav.github.io/Dolomiti-superski/>**

> A planning aid, not a safety device. The map can be wrong or out of date.
> On-site signs, closures and staff always come first.

**Install on iPhone:** open the link in Safari, tap Share, "Add to Home Screen", leave "Open as Web App" on, tap Add. Open the
new icon while you have signal and tap Menu, "Download for offline". **Android:** Chrome menu, "Add to Home screen", then the same download.

## What it does

- 471 lifts, about 1000 km of mapped pistes, huts, restaurants, bars, toilets and medical help. More detail as you zoom in.
- Flat map, 3D terrain (two fingers up, or the 3D button) and a winter satellite picture.
- Directions between any two places with a limit on difficulty, step by step, only over connected pistes (downhill) and lifts
  (allowed direction). If there is no way, it says so and why.
- Live navigation with voice: follows the GPS, announces the next step, plans again when you leave the route.
- Sellaronda in both directions, with a warning when the last pass may not be crossed by 15:30.
- Ski passes: Dolomiti Superski or a valley pass. The map dims what the pass does not cover, directions avoid it.
- About 3000 places to eat, with a short description, price level and guide awards where a source was found.
- Reported lift status with the time of the last update, never shown when it is old.

## Decisions

Choices were made in this order: skier safety, accuracy, working offline, ease of use, looks.

- **Directions follow the drawn network only.** Two pieces connect where they share a point in OpenStreetMap. Small mapping gaps
  are bridged by short walks that are shown as steps of their own. Directions of pistes are checked against the terrain.
  Freeride, ungroomed and closed ways are never used. A piste of unknown difficulty counts as black unless it is gentle.
  An official record never makes a piste easier than the map says.
- **Lift hours** come from the official records. A lift with unknown hours is used only between 9:00 and 16:00.
  Riding a lift down is offered only where the map data allows it, with a note to ask the staff.
- **15:30** is the advice of the [Val di Fassa ski area](https://www.fassa.com/en/ski-lifts-slopes/ski-tours/sellaronda) for crossing the last pass.
- **Status** is "reported", not "live": the official feed can lag by hours. It is asked for each time and never stored.
  The official [live page](https://www.dolomitisuperski.com/en/live-info) blocks automatic requests, so the app links to it.
- **Ski pass lists** were read from the operators' price lists and maps for 2026/27. Border lifts on which the sources
  disagree are not used and say "ask at the ticket office". Every lift on the map except practice carpets has a Dolomiti Superski record,
  so that pass has no limits in the app.
- **Places to eat.** Price level: usual main course under 15 € (€), 15 to 25 € (€€), over 25 € (€€€), from the place's own menu of 2024 or later.
  Quality: published guide awards with guide and year. Star ratings of review sites may not be copied, so there is a link instead. Unknown stays "unknown".
- **Offline.** One download of about 36 MB holds the map, 3D terrain, search and directions. The satellite picture is a second, optional download of about 23 MB.
- **iPhone limits.** The installed app has its own storage, so the download has to happen there. A web app gets no position in the
  background: during navigation the app must stay open. The screen is kept on where iOS allows it (18.4 or later for installed apps).
- **Privacy.** The position stays in memory: never saved, logged or sent. No analytics. Every file is served from this site;
  the only outside request is the lift status, without any information about the user.

## Sources

| What | Source | Licence |
| --- | --- | --- |
| Pistes, lifts, huts, services, base map | [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (the data OpenSkiMap shows) | ODbL 1.0 |
| Lift hours, numbers, reported status | Dolomiti Superski via [Open Data Hub](https://opendatahub.com) | CC0 |
| Places to eat | OpenStreetMap; LTS via Open Data Hub; places' own websites (facts, in our own words) | ODbL, CC0 |
| Awards | Michelin, Gault&Millau, L'Espresso, Gambero Rosso, Slow Food, Südtiroler Gasthaus: facts with a link | |
| Terrain | [Mapterhorn](https://mapterhorn.com) (Bozen, Trento, TINITALY, Copernicus and others) | see [LICENSE.md](docs/data/LICENSE.md) |
| Satellite picture | Contains modified Copernicus Sentinel data 2026 | free and open |
| Map engine, font | [MapLibre GL JS](https://maplibre.org), Noto Sans | BSD-3-Clause, OFL 1.1 |

## Code

`docs/` is the whole site: plain JavaScript modules, no build step, no dependencies to install. `scripts/` made the data:

```
fetch_osm.py, fetch_official.py, fetch_terrain.py       download
build_graph.py       ski.json      pistes, lifts, connections, hours
build_basemap.py, build_terrain.py, build_satellite.py  map tiles
build_pois.py        pois.json     places
build_passes.py      passes.json   ski passes
build_eat.py         eat.json      places to eat (adds them to pois.json)
build_manifest.mjs   files.json, sw.js   run it after every change in docs/
```

Tests: `npm test` (data, routes, guidance, privacy), `node --test tests/browser/*.test.cjs` (phone-sized browser, needs Playwright; `BROWSER=webkit`
uses Safari's engine) and `node tests/iphone/run.mjs` (Safari in the iPhone simulator, on a Mac). All of them run on GitHub for every change.

The code is free to use; the data keeps the licences above.
