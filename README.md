# Dolomiti Ski Map

A free ski map for the Sellaronda and all twelve Dolomiti Superski areas, made for the phone in your pocket.
Private and unofficial, not affiliated with Dolomiti Superski. English, Italian and German, no login, no tracking, works offline.

**Open it: <https://kuronoav.github.io/Dolomiti-superski/>**

> A planning aid, not a safety device. The map can be wrong or out of date. The app itself keeps its notes short: what has to be read once is under Menu, Safety and sources; a warning appears where it changes what to do now.
> On-site signs, closures and staff always come first.

**Install on iPhone:** open the link in Safari, tap Share, "Add to Home Screen", leave "Open as Web App" on, tap Add. Open the
new icon while you have signal and tap Menu, "Download for offline". **Android:** Chrome menu, "Install and create shortcut" (on older
versions "Add to Home screen"), then the same download.

## What it does

- 468 lifts, more than 1000 km of mapped pistes, huts, restaurants, bars, toilets and medical help. More detail as you zoom in.
- Flat map, 3D terrain (two fingers up, or the 3D button) and a winter satellite picture.
- Directions between any two places with a limit on difficulty, step by step, only over connected pistes (downhill) and lifts
  (allowed direction). If there is no way, it says so and why.
- Live navigation with voice: follows the GPS, announces the next step, plans again when you leave the route or take another lift.
  Planned or started on a lift, the way begins at its next station; started half way along, it goes on from there.
  Without a usable position the steps go on by hand.
- Sellaronda in both directions, with a warning when the last pass may not be crossed by 15:30.
- Ski passes: Dolomiti Superski or a valley pass. The map dims what the pass does not cover, directions avoid it.
- 102 ski pass offices, desks and machines next to the lifts, with opening hours where the operator publishes them.
- About 3000 places to eat, with a short description, price level, guide awards and opening dates where a source was found.
- Reported lift status with the time of the last update, never shown when it is old.
- Weather on the mountain: the bulletin of South Tyrol's weather service for today and tomorrow (degrees at 2000 and 3000 m, wind, freezing level, snow line, a few words) and the four days after, in the language of the app.
  The last one can be read without a signal, with its time, as long as it says something about today or tomorrow. And about 130 webcams in the twelve areas, most with their picture.
- The day or the season as a picture to share, drawn on the phone. The way done is on it only if one likes, and only where it ran along pistes and lifts, from the first station or piste to the last.
- Friends on the map: a group with a name and a code, no account. Whoever creates it is its admin: renames it, removes people, changes the code, closes it for everybody. Everybody who shares sees the others with the time of their position, and gets directions to them.
  The list says where each of them is (run, lift or hut). Or one message with the place where one is now, for any messenger.
- In the group: a meeting point (a place on the map and a time) that anybody can set for all; the app proposes the three huts that the last of the group reaches soonest, with everybody's minutes, within what each of them skis and their ski pass covers. And a ranking of the day (top speed, runs, km, descent) for those who take part.
- Tracker without a destination: one tap starts the GPS, with the speed on the map and a line of the way done. My day: top speed, runs, distance, descent and lifts, worked out on the phone.
  My season adds up the days: a date and numbers for each, never a place, and only on that phone.
- "Report a mistake" on every run, lift and place, and in the menu for what is missing: it becomes a normal message that is sent by hand, with the place and the way just skied only if one likes. The link at its end shows it on the map.
- Sun on the pistes: on the page of every run and hut the hours at which the sun reaches it today, and on the map any hour of the day. Worked out on the phone from the height of the mountains around; clouds and trees are not in it.
- For hotels and huts: a sign with a QR code (or the link alone), made in the app. Guests who scan it have the house as the finish of their day: the app says until when they have to start back, and shows the way.
  A house that nobody reaches from the pistes is refused; it can name the valley station where its guests come down instead.
- An emergency page with 112, the position to read out and the nearest lift. It works even when nothing else has loaded.

## Decisions

Choices were made in this order: skier safety, accuracy, working offline, ease of use, looks.

- **Directions follow the drawn network only.** Two pieces connect where they share a point in OpenStreetMap. Small mapping gaps
  are bridged by short walks that are shown as steps of their own. Directions of pistes are checked against the terrain.
  Freeride, ungroomed and closed ways are never used. A piste of unknown difficulty counts as black unless it is gentle.
  Less than 80 almost level metres of a harder run beside a lift do not count against the limit. Whoever already stands on a harder run is led down it: nobody is sent off a piste on foot.
  961 pistes are matched with 865 of the 957 active official records; where the two disagree, Dolomiti Superski's record (the one its own map and app show) decides on colour, number and name;
  the number of other maps stays on the page of the run and can be searched. Only a piece that the operator's printed map of this winter shows harder keeps the harder colour. Lifts carry the official number in the same way,
  except Cherz I and II at Arabba: the two records have each other's number there, against both printed maps.
  The other 92 were looked at one by one: second records or parts of runs that are on the map, fun parks, toboggan runs and internal connections, except the runs under Known gaps.
- **The whole map was read a second time** (December 2026): every run, number, colour and joint of the twelve areas was compared with the operators' printed maps for 2026/27, the official records,
  the run register of South Tyrol, aerial photos and Sentinel-2 snow pictures, and each finding was checked by another reader; the finished map was then checked once more. About 180 corrections came out of it: lines that are not runs
  (among them the "skiweg Moena", never opened, and the road Saltria - Monte Pana, where a ski bus runs) are gone, runs that missed the groomed slope are drawn again,
  wrong numbers and colours are changed, and places where one simply skis or steps across are joined. All of them are listed with their reason in `scripts/corrections.py`.
- **Then the printed maps were read frame by frame** (29 December 2026): the map of Dolomiti Superski for each of the twelve areas and the operators' own ones, cut into 222 enlarged frames. Every slope was written down before our
  map was opened, then compared; numbers and badge colours were also compared by machine. Most of the maps are of 2026/27, Alta Badia of 2025/26, Val di Fiemme, Civetta and Cortina of 2024/25.
  All but about a dozen of the numbered slopes were there already. Pieces that were missing were drawn, slopes that could not be reached on blue runs are joined, numbers at Forcella Pecol were shifted by one piece.
- **And every line was laid on a snow picture:** Sentinel-2 on 7 April 2026, when the meadows were bare and only the groomed runs still white. Runs where the picture shows no snow although the others nearby have it were looked at one by one, and so were
  white bands without a run. Three lines of OpenStreetMap were wrong and are corrected: 43A and 44A at Carezza lay up to 170 m beside the run, and a line from Gran Paradiso to Piz Seteur does not exist.
- **Three kinds of runs are marked:** fun slopes are only drawn and never used for directions; runs that are often shut, or whose line is not certain, are used only while they are reported open that day;
  links that nobody checks or secures (Cortina) are named so in the step.
- **Runs that OpenStreetMap does not have:** 45 runs or pieces of runs were drawn for this app from the open run register and aerial photos of the Province of Bolzano, the
  aerial photos of the Province of Trento, Sentinel-2 pictures and, for one link at Falzarego, a public GPS track of OpenStreetMap (`scripts/extra_runs.json`), each checked by a second reading against the operator's record, the printed map and the terrain. Such a line may be some metres off.
  Seven strips that OpenStreetMap has only as an area, without a line, run through the middle of that area from one run down to the next (Diego to Col dei Rossi, Valbonetta to Malga Ces); found by comparing every mapped area with the lines in it.
- **Lift hours** come from the official records: the ones of the day whenever there is a signal, the stored ones otherwise. For nine lifts without hours there they were read on the operators' pages. A lift with unknown hours is used only between 9:00 and 16:00.
  The way down is always on skis, also when a lift would be quicker. A lift down is used only where no open, connected piste within the chosen difficulty leads down,
  or where skiing would miss the last lift or the last pass; the page of the route says which. It is allowed only where the map data says so, with a note to ask the staff.
- **15:30** is the advice of the [Val di Fassa ski area](https://www.fassa.com/en/ski-lifts-slopes/ski-tours/sellaronda) for crossing the last pass.
- **During navigation** a late last pass has priority over every other message, a closed lift is never given as an instruction,
  and a plan made for another day, hour or place is planned again for now, from the skier's position. Warnings are never covered, also on small phones and with large text (tested).
- **Status** is "reported", not "live": the official feed can lag by hours. It is asked for each time and never stored.
  A lift that ran this season, was reported closed and has had no news for 36 hours is shown as "perhaps closed" (after the storm of 25 December one record stayed closed
  while a web search showed the operators' own pages listing the lift as open; those pages refuse automatic requests). Directions use it only where it saves a quarter of an hour, with a note.
  Runs are the other way round: many were reported closed before the season and never renewed. Run 4 at Arabba is one of them, although the operators
  (valgardena.it, altabadia.org) showed the Sellaronda open both ways on 28 December. Such a run is used, with a note, where it saves a quarter of an hour. One reported closed during the season is not used that day.
  The official [live page](https://www.dolomitisuperski.com/en/live-info) blocks automatic requests, so the app links to it.
- **Ski pass lists** were read from the operators' price lists and maps for 2026/27. Border lifts on which the sources
  disagree are not used and say "ask at the ticket office". Every lift on the map except practice carpets has a Dolomiti Superski record,
  so that pass has no limits in the app.
- **The sun.** `sun.gz` holds, for every 120 m of piste and every place to eat beside one, how high the mountains stand in 39 directions, from the terrain of the app. The phone works out where the sun stands and compares.
  Checked against Sentinel-2 pictures of 26 February and 28 March 2026, taken at 11:18: of the points that should lie in the shade 97 % are dark there, of those well inside it all are.
- **Hotels and addresses.** `stays.gz` holds about 7400 places to stay and 50,000 house numbers near the lifts (OpenStreetMap, the South Tyrol tourist record, Overture Maps), so that a hotel or a pasted address is found on the phone: what is typed is sent nowhere. If a number is not mapped, the closest one is offered and named as such. From close by the map shows the houses too.
  Overture knows 450 more places to eat as well. Its position is taken only where Meta or Microsoft are sure of it (12 m off in the middle, compared with OpenStreetMap) or where the house number is on the map; the rest is left out.
- **The link of a hotel** holds the name and the place of the house after the #, which no server gets to see. An iPhone keeps Safari and the app on the Home Screen apart; so that the house is there too,
  the page takes its manifest away as long as the day ends there, and the icon then starts with the link. This could not be tried on a real iPhone.
- **The best place to meet** is never over the last pass after 15:30, nor after 16:30, when the pistes close, nor one that is known to be closed at that hour. Where the group can meet only over a harder run than somebody likes, it says for whom.
- **Ski pass offices** are listed only where a lift starts within about 400 m; offices in towns away from the lifts are left out.
  Each one was found on a page or piste map of the lift company or tourist board for this winter and checked a second time.
  Where the source names only the lift, the mark stands at its station and the app says so.
- **Places to eat.** Price level: usual main course under 15 € (€), 15 to 25 € (€€), over 25 € (€€€), from the place's own menu of 2024 or later.
  Quality: published guide awards with guide and year.
  Opening dates of this winter: the official list of the Val di Fassa huts. Corrections made by checking against the places' own pages are in
  `scripts/place_fixes.json`. What is not known is left out.
- **Offline.** One download of about 36 MB holds the map, 3D terrain, search and directions. The satellite picture is a second, optional download of about 23 MB.
- **iPhone limits.** The installed app has its own storage, so the download has to happen there. A web app gets no position in the
  background: during navigation the app must stay open. The screen is kept on where iOS allows it (18.4 or later for installed apps).
- **Speed.** All parts of the page are asked for at once, the first notice and the emergency page open before the map data, and everything is
  packed for slow lines (2.2 MB for the first start). After the first visit the app starts from the phone, without the network.
- **If the map stops the browser** twice in a row, the app opens without it: directions, search, places and the emergency page still work,
  and one tap tries the map again.
- **Privacy.** The position stays in memory: never saved, never logged. It leaves the phone in two cases only, both started by the skier: while it is shared with friends, encrypted,
  and in a message sent by hand to a person of their choice. No analytics. Every file is served from this site. The only other outside requests are the lift status and the weather bulletin, without any
  information about the user; the pictures of the webcams of one area, asked for when their page is opened (those servers see the internet address and which area is looked at, no referrer and nothing else);
  and, on a phone that is in a group, the relays below.
- **Sharing with friends** needs something in the middle that passes notes on: two phones cannot find each other by themselves, and this app has no server.
  It uses four free open [Nostr](https://github.com/nostr-protocol/nips) relays at the same time (nos.lol, relay.primal.net, offchain.pub, relay.nostr.net); one that works is enough.
  Names and positions, the hardest piste somebody skis and their ski pass leave the phone encrypted (AES-256-GCM) with a key made from the group's code (55 random bits, slowed down with PBKDF2). A relay sees an internet address,
  a room number that changes every day, a throwaway sender and notes of equal size. Whoever has the code can read along, so it is for friends only.
  It is off until switched on, sends every 20 seconds at most, ends at 17:00, or at the hour one chooses (after three hours for those who start later), and can be stopped at any time, which replaces the last note by an empty one.
  The empty note is written down on the phone before it goes out: without a signal, or when the phone stops the app at that moment, it goes out as soon as the app is open with a signal. A position is always shown with its age, disappears after three hours at most, and notes ask the relays to delete them by then.
  The phone keeps the code and the name until the skier leaves the group, never a position.
- **Ranking and meeting point** lie sealed in a third room that changes every day and is forgotten at four in the morning. Nobody is in the ranking unasked. A note there holds a name, four figures of the day and, from whoever set it,
  the meeting point: a place chosen from the map, never where somebody stands. The figures are what each phone has counted itself while the app was open; nobody checks them.
  A run counts when a good part of it was skied (400 m, less on a short one), once between two lifts. On simulated days (twelve kinds, with a noisy GPS) runs came out up to 12 % too many, kilometres up to 5 % too few,
  the top speed a few km/h below the highest moment and never above it; with the phone in Low Power Mode the kilometres are about a quarter too few.
- **The admin of a group** has powers although there is no server to enforce them. The code is a fingerprint (PBKDF2) of the admin's public key, so everybody with the code can check who the admin is, and nobody else can pass for one.
  Nobody can be shut out of a group whose code they know, so removing somebody changes the code: each of the others gets the new one in a letter that only their phone can open (ECDH on secp256k1, AES-256-GCM), and moves by itself.
  A phone hears all relays before it sends a position (a slow one for a few seconds). The name of the group and who is in it lie sealed in a second room with a fixed number, for 30 days; the word that the code has changed, with the letters, for 240 days, so that it still reaches whoever comes back months later. Positions never lie there.
  Which phone is behind a throwaway sender is proven by a signature inside the sealed note, so nobody can pass for somebody else. A member with a changed app can still invent further members: a group is as trustworthy as those in it.
  The admin's key and the names of the members are only on the admin's phone. Groups from before this was added go on without an admin.
- **Top speed** counts only when two readings in a row have it, it agrees with the way covered, was reached on a piste and not on a lift. It is an estimate: only the numbers of the day are kept, no places.
  The tracker ends at the same hour as sharing, and goes on by itself when the phone has closed the app in between.
  The line that it draws stays in memory and is gone when the app is closed; it can also be taken off by hand.
- **Opening hours and reviews from Google Maps** may not be copied into another app, and Google's interface needs a key with a bill. Every place therefore has a button that opens its page there.
  The hours shown in the app are the ones in OpenStreetMap, with the year somebody last changed or checked the place.

## Known gaps

- The link from Monte Pana to the Saslong finish is left out: it is in OpenStreetMap and printed on the 2026/27 maps of Val Gardena (black) and Alpe di Siusi (red), but it has no official record or status,
  no groomed band was visible in April 2026, and it was reported not to exist.
- Official runs that no open source shows clearly enough to draw them: Raccordo Monzoni (62, San Pellegrino, closed and not in the official app), Kids Cross Jochtal (16, new and closed), Dolomia Fun Slope (38, San Martino, not in the official app), Panorama (57, Feldthurns), Daniela (Val Gardena), Sponata - Gardenaccia variante (Alta Badia), Campo scuola Col da Fae (Campitello)
  and the red link at Passo Gardena past the valley station of lift 42: it is printed on one map, the official app ends the run at the lift, and so does this one. The link at Falzarego from the foot of the drag lift 3 to run 4 is on the map, but used only while it is reported open: its record says closed.
- The drag lift Mitterwiese (206, Gitschberg) with the upper part of run 21 is on the map 2026/27, but its record is not open and has no season: it is left out until it runs.
- Steinermandl II (15, Jochtal) is new and on no open picture yet: its ends are known, the line between them is schematic. It is used only while it is reported open, and so are Larici (37) and Paradiso II (10) at San Martino.
  The same holds for the lower half of the Raccordo Ferrari (Passo Rolle), where the road of the pass has to be crossed on foot. Funparks and boardercross lines are drawn only where OpenStreetMap has them.
- The run from Croda Rossa on to Padola is left out: the operator says that this link is not open yet and a bus replaces it.
- Hours are unknown for 69 of 468 lifts. Most are practice lifts; the larger ones are Piz Seteur 2, Fedare - Nuvolao, Croda Negra, Rio Canedo, Castellazzo, Antermoia, Panorama (501),
  Ra Valles - Cima Tofana, Guggenberg, San Marco, Col de Varda, Berglift and La Loita. The app says so at the step.
- Ski patrol posts were not found in any free source. The app shows doctors, pharmacies, hospitals and first-aid points that are mapped.
- About 1150 of the 3000 places to eat have a description and about 100 a price. For the rest the page shows the usual price of that kind of place and a button to Google Maps.
- Opening hours were published for 45 of the 102 ski pass offices. No office could be proven at Dantercepies, Passo Gardena and Passo Sella.
- Travel times are estimates for an average skier without queues.
- Opening dates are known only for 62 huts of the Val di Fassa, daily hours for about 430 of the 3000 places, 76 of them at the pistes.
- With a locked phone, or another app in front, a web app gets no position: friends then see the last one. The dark pocket screen keeps the app open instead, at the price of battery.
- The four relays are run by volunteers without any promise. If all of them are down, friends do not see each other; the one-time message still works.

## How it was tested

- **Routes:** several hundred journeys in and between all areas, at every difficulty, each step checked to start where the last one ends, to go
  downhill on pistes and in the allowed direction on lifts, inside the opening hours.
- **Second planner:** a second route planner, written separately on the raw map data, was run against this one: 13,398 pairs of places in all twelve areas with two limits of difficulty. It found
  twelve mistakes (28 December), all corrected and now tests. What is left are different preferences (this app avoids riding a lift down) and practice slopes on their own. Both use the same map data: a mistake in that would not show.
- **The official app:** My Dolomiti was run on a simulated phone. About 230 journeys, from two neighbouring lifts to whole valleys, were asked of both; where the two joined runs and lifts differently, the place was looked at
  on aerial photos. 15 joints missing here were added; at the others no groomed way could be seen, and they were left as they are. The 121 records that had no run here were looked up on its map one by one:
  most are on this map under another name, are funparks or are not in the app either; six runs were missing and are on this map now. For about 100 slopes the line in the app was laid beside ours: 7 and 8 at Plan de Corones were
  exchanged, the blue Val Setus - Cir at Passo Gardena and Ski Cross Monzoni (61) were missing. The app's lines are rough in places (30B at Tschein, 44A at Carezza, 93, 94 and 96 at Auronzo); there the printed map and the snow pictures decide.
- **Published tours:** 19 tours and pieces of advice of the operators (Sellaronda, Olympia, Great War, Santa Croce, Marmolada, Fassa, Latemar and others) were compared with the directions, also with the reported closures of the day.
- **Lifts of South Tyrol:** positions compared with the lift register of the Province of Bolzano; two lifts rebuilt in 2025 (Kameriot, Dolomiti) were moved to their new stations.
- **Guidance:** 413 simulated journeys in all areas (2400 km) with an inaccurate GPS, wrong turns, other lifts, breaks and gaps in the signal.
  Without any fault (a wrong or late instruction, an unnecessary new route): 94 % with a GPS error of up to 12 m, 73 % with 18 to 25 m. Several of the rest are the last 100 m on foot in Cortina, where the arrival is shown too early.
- **Friends:** two phone-sized browsers in one group through relays played by the test: what each sees, what leaves the phone, loss of signal, restart, stop and evening, ranking, meeting point; and by hand through the four real relays with made-up places.
- **Top speed and tracker:** a simulated skier with known speeds, a noisy GPS, jumps, a cable car and a bus.
- **Screens, offline, updates, navigation with simulated GPS:** phone-sized Chromium and WebKit (the engine of Safari).
- **Buttons:** the end of the touch presses the button it began on (`docs/js/tap.js`). An iPhone drops its own click after a press of 0.75 s, with a second finger or the palm
  on the glass, and when another button appears during the touch (WebKit bugs 271790 and 324286): with gloves and a map that changes all the time that happened often.
- **Testers:** on 29 December eight testers used the whole app from different sides (first visit, routes, guidance, friends, offline, looks, code, contents) and reported about 100 faults. They were reproduced and corrected, most with a test of their own (`tests/browser/details.test.cjs`, `tests/routes.test.js`), and the corrections were read by six other reviewers.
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
| 45 runs, lines drawn again, stations of two lifts | [Province of Bolzano](https://geokatalog.buergernetz.bz.it) (run and lift register, aerial photo 2023), Province of Trento (aerial photo 2015), modified Copernicus Sentinel data 2026 | CC0, CC BY 4.0, free and open |
| Lift hours, numbers, reported status | Dolomiti Superski via [Open Data Hub](https://opendatahub.com) | CC0 |
| Weather | Mountain bulletin of the [weather service of South Tyrol](https://weather.province.bz.it/en) via Open Data Hub: one for the whole region, asked for with the language only | CC0 |
| Webcams | Dolomiti Superski via Open Data Hub: the list (names written by hand); the pictures come from the cameras' own servers while the page is open | CC0 |
| Ski pass offices | Pages and piste maps of the lift companies and tourist boards for 2026/27 (facts with a link), Open Data Hub, OpenStreetMap | |
| More hotels and places to eat | [Overture Maps Foundation](https://overturemaps.org), release 2026-12-16 (Meta, Microsoft, Foursquare, BrightQuery); hotels of South Tyrol: LTS via Open Data Hub | CDLA-Permissive 2.0, Apache 2.0, CC0 |
| Places to eat, their hours | OpenStreetMap; LTS via Open Data Hub; places' own websites (facts, in our own words) | ODbL, CC0 |
| Awards | Michelin, Gault&Millau, L'Espresso, Gambero Rosso, Slow Food, Südtiroler Gasthaus: facts with a link | |
| Terrain | [Mapterhorn](https://mapterhorn.com) (Bozen, Trento, TINITALY, Copernicus and others) | see [LICENSE.md](docs/data/LICENSE.md) |
| Satellite picture | Contains modified Copernicus Sentinel data 2026 | free and open |
| Map engine, signatures, font | [MapLibre GL JS](https://maplibre.org), [noble-secp256k1](https://github.com/paulmillr/noble-secp256k1), Noto Sans | BSD-3-Clause, MIT, OFL 1.1 |

## Code

`docs/` is the whole site: plain JavaScript modules, no build step, no dependencies to install. `scripts/` made the data:

```
fetch_osm.py, fetch_official.py, fetch_terrain.py       download
build_graph.py       ski.json      pistes, lifts, connections, hours
corrections.py       the corrections of the map data, extra_runs.json the runs drawn by hand: both read by build_graph.py
build_basemap.py, build_terrain.py, build_satellite.py  map tiles
build_pois.py        pois.json     places (refresh_distances.py after a change of the network)
build_passes.py      passes.json   ski passes
build_eat.py         eat.json      places to eat (adds them to pois.json)
fix_places.py        corrections, double entries and opening dates from place_fixes.json
eat_hours.py         daily hours of places to eat from OpenStreetMap
fetch_places.py      (raw data)    Overture Maps and the South Tyrol record of places to stay
more_places.py       pois.json     hotels and places to eat from Overture Maps and the South Tyrol record
build_stays.py       stays.gz      hotels and house numbers near the lifts
build_sun.py         sun.gz        how high the mountains stand around every piste and hut
build_webcams.py     webcams.json  webcams that work, with the names of webcam_names.json; run it now and then, cameras come and go
add_offices.py       ski pass offices next to the lifts from ski_pass_offices.json
build_manifest.mjs   files.json, sw.js   run it after every change in docs/
```

Reports about mistakes: `node scripts/read_report.mjs < messages.txt` prints what each link in the messages says and which runs the way touches.

Tests: `npm test` (data, routes, guidance, privacy), `node --test tests/browser/*.test.cjs` (phone-sized browser, needs Playwright; `BROWSER=webkit`
uses Safari's engine) and `node tests/iphone/run.mjs` (Safari in the iPhone simulator, on a Mac). The first two run on GitHub for every change,
the last one when its own files change or on request.

**Publishing:** GitHub Pages serves the folder `docs/` of the branch `main` (Settings, Pages, "Deploy from a branch", `main`, `/docs`).

The code is free to use; the data keeps the licences above.
