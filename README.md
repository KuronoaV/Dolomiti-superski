# Dolomiti Ski Map

A free ski map for the Sellaronda and all twelve Dolomiti Superski areas, made for the phone in your pocket.
Private and unofficial, not affiliated with Dolomiti Superski. English and Italian, no login, no tracking, works offline.

**Open it: <https://kuronoav.github.io/Dolomiti-superski/>**

> A planning aid, not a safety device. The map can be wrong or out of date.
> On-site signs, closures and staff always come first.

**Install on iPhone:** open the link in Safari, tap Share, "Add to Home Screen", leave "Open as Web App" on, tap Add. Open the
new icon while you have signal and tap Menu, "Download for offline". **Android:** Chrome menu, "Install and create shortcut" (on older
versions "Add to Home screen"), then the same download.

## What it does

- 468 lifts, about 1000 km of mapped pistes, huts, restaurants, bars, toilets and medical help. More detail as you zoom in.
- Flat map, 3D terrain (two fingers up, or the 3D button) and a winter satellite picture.
- Directions between any two places with a limit on difficulty, step by step, only over connected pistes (downhill) and lifts
  (allowed direction). If there is no way, it says so and why.
- Live navigation with voice: follows the GPS, announces the next step, plans again when you leave the route or take another lift.
  Planned or started on a lift, the way begins at its next station; started half way along, it goes on from there.
  Without a usable position the steps go on by hand.
- Sellaronda in both directions, with a warning when the last pass may not be crossed by 15:30.
- Ski passes: Dolomiti Superski or a valley pass. The map dims what the pass does not cover, directions avoid it.
- 103 ski pass offices, desks and machines next to the lifts, with opening hours where the operator publishes them.
- About 3000 places to eat, with a short description, price level, guide awards and opening dates where a source was found.
- Reported lift status with the time of the last update, never shown when it is old.
- An emergency page with 112, the position to read out and the nearest lift. It works even when nothing else has loaded.

## Decisions

Choices were made in this order: skier safety, accuracy, working offline, ease of use, looks.

- **Directions follow the drawn network only.** Two pieces connect where they share a point in OpenStreetMap. Small mapping gaps
  are bridged by short walks that are shown as steps of their own. Directions of pistes are checked against the terrain.
  Freeride, ungroomed and closed ways are never used. A piste of unknown difficulty counts as black unless it is gentle.
  784 pistes are matched with 718 official records; where the two disagree the app shows and uses the harder grade.
- **Lift hours** come from the official records. A lift with unknown hours is used only between 9:00 and 16:00.
  The way down is always on skis, also when a lift would be quicker. A lift down is used only where no open, connected piste within the chosen difficulty leads down,
  or where skiing would miss the last lift or the last pass; the page of the route says which. It is allowed only where the map data says so, with a note to ask the staff.
- **15:30** is the advice of the [Val di Fassa ski area](https://www.fassa.com/en/ski-lifts-slopes/ski-tours/sellaronda) for crossing the last pass.
- **During navigation** a late last pass has priority over every other message, a closed lift is never given as an instruction,
  and a plan made for another day, hour or place is planned again for now, from the skier's position. Warnings are never covered, also on small phones and with large text (tested).
- **Status** is "reported", not "live": the official feed can lag by hours. It is asked for each time and never stored.
  A lift that ran this season, was reported closed and has had no news for 36 hours is shown as "perhaps closed" (after the storm of 25 December one record stayed closed
  while a web search showed the operators' own pages listing the lift as open; those pages refuse automatic requests). Directions use it only where it saves a quarter of an hour, with a note.
  The official [live page](https://www.dolomitisuperski.com/en/live-info) blocks automatic requests, so the app links to it.
- **Ski pass lists** were read from the operators' price lists and maps for 2026/27. Border lifts on which the sources
  disagree are not used and say "ask at the ticket office". Every lift on the map except practice carpets has a Dolomiti Superski record,
  so that pass has no limits in the app.
- **Ski pass offices** are listed only where a lift starts within about 400 m; offices in towns away from the lifts are left out.
  Each one was found on a page or piste map of the lift company or tourist board for this winter and checked a second time.
  Where the source names only the lift, the mark stands at its station and the app says so.
- **Places to eat.** Price level: usual main course under 15 € (€), 15 to 25 € (€€), over 25 € (€€€), from the place's own menu of 2024 or later.
  Quality: published guide awards with guide and year. Star ratings of review sites may not be copied, so there is a link instead.
  Opening dates of this winter: the official list of the Val di Fassa huts. Corrections made by checking against the places' own pages are in
  `scripts/place_fixes.json`. Unknown stays "unknown".
- **Offline.** One download of about 36 MB holds the map, 3D terrain, search and directions. The satellite picture is a second, optional download of about 23 MB.
- **iPhone limits.** The installed app has its own storage, so the download has to happen there. A web app gets no position in the
  background: during navigation the app must stay open. The screen is kept on where iOS allows it (18.4 or later for installed apps).
- **Speed.** All parts of the page are asked for at once, the first notice and the emergency page open before the map data, and everything is
  packed for slow lines (2.2 MB for the first start). After the first visit the app starts from the phone, without the network.
- **If the map stops the browser** twice in a row, the app opens without it: directions, search, places and the emergency page still work,
  and one tap tries the map again.
- **Privacy.** The position stays in memory: never saved, logged or sent. No analytics. Every file is served from this site;
  the only outside request is the lift status, without any information about the user.

## Known gaps

- The black link from Monte Pana to the Saslong finish is left out: it is on the operator's map 2025/26 and in OpenStreetMap, but it has no record or status in the official data and was reported not to exist.
- Official runs that OpenStreetMap does not have, so they are missing here: Stries (44, Cortina), La Ciampinoi (Val Gardena, 515 m),
  Pre Dai Corf - Gran Risa (17A, Alta Badia), Crazy Horse (18, Plose) and the small slopes of Deutschnofen, Terenten and Antermoia.
- Hours are unknown for 82 of 468 lifts. Most are practice lifts; the larger ones are mainly in Cortina (Cortina Skyline, Col de Varda, San Marco,
  Rio Gere - Son Forca, Fedare - Nuvolao), and Cherz I, Piz Seteur 2, Pradel - Rodella and Vigo - Catinaccio. The app says so at the step.
- Ski patrol posts were not found in any free source. The app shows doctors, pharmacies, hospitals and first-aid points that are mapped.
- About 1150 of the 3000 places to eat have a description and about 100 a price. The rest say "unknown".
- The official My Dolomiti app could not be run for a comparison. Runs, lifts, grades and hours were checked against the operator's open data instead.
- Opening hours were published for 45 of the 103 ski pass offices. No office could be proven at Dantercepies, Passo Gardena and Passo Sella.
- Travel times are estimates for an average skier without queues.
- Opening dates are known only for 62 huts of the Val di Fassa.

## How it was tested

- **Routes:** several hundred journeys in and between all areas, at every difficulty, each step checked to start where the last one ends, to go
  downhill on pistes and in the allowed direction on lifts, inside the opening hours.
- **Guidance:** 413 simulated journeys in all areas (2400 km) with an inaccurate GPS, wrong turns, other lifts, breaks and gaps in the signal.
  Without any fault (a wrong or late instruction, an unnecessary new route): 94 % with a GPS error of up to 12 m, 73 % with 18 to 25 m. Several of the rest are the last 100 m on foot in Cortina, where the arrival is shown too early.
- **Screens, offline, updates, navigation with simulated GPS:** phone-sized Chromium and WebKit (the engine of Safari).
- **Looks:** measured on pictures of the screen: the glass blurs what is behind it (also in Safari on simulated iPhones with iOS 18.6 and 26.2), every word on it
  has enough contrast on the map and on the satellite picture, and every map symbol is centred and has no border.
- **Safari on a simulated iPhone** (iOS 18.6 and 26.2): start, position, search, directions, navigation, all pages, download, start without a network.
  The simulators on GitHub's virtual Macs cannot draw 3D graphics, so there the app runs without the map. The map itself, with 3D and satellite
  picture, was tested with WebKit on a Mac with Apple graphics.
- **Not tested:** a physical iPhone or Android phone, and the slopes. Nobody has skied with this app yet.

## Sources

| What | Source | Licence |
| --- | --- | --- |
| Pistes, lifts, huts, services, base map | [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (the data OpenSkiMap shows) | ODbL 1.0 |
| Lift hours, numbers, reported status | Dolomiti Superski via [Open Data Hub](https://opendatahub.com) | CC0 |
| Ski pass offices | Pages and piste maps of the lift companies and tourist boards for 2026/27 (facts with a link), Open Data Hub, OpenStreetMap | |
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
fix_places.py        corrections, double entries and opening dates from place_fixes.json
add_offices.py       ski pass offices next to the lifts from ski_pass_offices.json
build_manifest.mjs   files.json, sw.js   run it after every change in docs/
```

Tests: `npm test` (data, routes, guidance, privacy), `node --test tests/browser/*.test.cjs` (phone-sized browser, needs Playwright; `BROWSER=webkit`
uses Safari's engine) and `node tests/iphone/run.mjs` (Safari in the iPhone simulator, on a Mac). The first two run on GitHub for every change,
the last one when its own files change or on request.

**Publishing:** GitHub Pages serves the folder `docs/` of the branch `main` (Settings, Pages, "Deploy from a branch", `main`, `/docs`).

The code is free to use; the data keeps the licences above.
