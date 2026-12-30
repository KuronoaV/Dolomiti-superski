"""Corrections of the map data, applied by build_graph.py before the network is built.

The whole map was read a second time in December 2026: every run, number, colour and joint was compared with the operators' printed maps for 2026/27, the official
records, the register of ski runs of South Tyrol, aerial photos and Sentinel-2 pictures of April and December 2026, and each finding was then checked by another reader.
Only what both readings agreed on is here. Numbers are ids of OpenStreetMap ways; places are longitude and latitude.
"""

# ---------------------------------------------------------------- not on the map: no longer there, never there, or not a run
REMOVED = {
    1597387738, 172645946, 1061407840,  # drag lift abandoned according to its note only; gondola "open only in summer"; private cable car of a power company
    49246982, 325826330, 325826331, 49248801, 474485949, 921667478, 921667479,  # Palma (Zoldo): lift and runs are not on the operator's list (skicivetta.com, read 2026-12-28)
    1239280934,  # "Verbindung Monte Pana-Saslong": on the maps of Val Gardena (black) and Alpe di Siusi (red) for 2026/27, but without a record or a status, no groomed band in April 2026, and reported not to exist: left out until it is confirmed
    1479530988,  # three points from the top of Gran Paradiso to the gondola Piz Seteur 2: on neither map nor in the official app, nothing groomed in April 2026
    211196050,  # 44A as drawn in OpenStreetMap: nothing groomed there in April 2026; the real one, 170 m further west, is in extra_runs.json
    1463179197,  # "II - Popera" on to Padola: the operator says that this ski link is not open yet and a bus replaces it (dreizinnen.com, read 2026-12-27)
    48468607,  # Plose "Trainingspiste - CAI": neither on the operator's map for 2026/27 nor in its list of slopes
    # Val Gardena, Alpe di Siusi
    168308941, 30122436,  # 8 m drawn twice at Charly; loop between trees near Monte Pana
    938008636, 690523953,  # works track beside run 5 near Ciampinoi
    1361973851, 444734366,  # edge of the pass road at Plan; across the Col Raiser road between houses
    1493997681,  # way to a hut on Alpe di Siusi
    38913894, 38913895, 209266750, 209266751, 411775989, 587129643, 678491134, 692605178, 692605180, 706817525, 885873860, 1294780542, 672504434,  # Saltria - Monte Pana: the road of the ski bus
    # Alta Badia
    1596820055, 263014394, 568761479,  # ring round a station and line through the trees at Colfosco; 45 Col Pradat drawn twice
    331117760, 795232517,  # stub to a car park; up to the road and back at Badia
    # Arabba
    1597387859,  # old run of a lift that is gone, Val d'Arei
    # Kronplatz
    106092229, 1585621389, 1233494973,  # steps at the old middle station; a connector drawn twice
    # 3 Zinnen: Moos - Sexten before it was rebuilt, 7a, outlines of practice areas, a platform of Vierschach station, black piece at the top of lift 50
    773742062, 245610102, 245610101, 539304870, 775975771, 775984725, 298171282, 308231908,
    # Val di Fiemme, Obereggen
    51646818, 29388232, 29388233, 1467077105,  # 7 Skiweg Reiterjoch drawn twice; extra strands and a farm track at Petersberg
    # San Pellegrino, Lusia: walks and a yard, no snow on them while the runs beside were white
    1473407863, 1592891382, 198760145, 200908168, 913615151, 1035808959,
    # San Martino, Passo Rolle: road beside the end of Col Verde, strands without a groomed band
    645631213, 60638448, 1189087340,
    # Gitschberg: forest road and farm road
    101713947, 1103514108,
}

# ---------------------------------------------------------------- drawn, but never used for directions
DRAWN = {874580172, 654261088, 1595227248, 1595227249, 913615150,  # fun slopes; Rabbit Skicross stays in use, it is the only way back to Campigol
         263014386}  # Arabba: from Ornella across to Sourasass, on no map and in no list
# used only while the official record says "open"
ONLY_OPEN = {99343073,  # Stries, lower part: crosses the building site of the sliding centre
             1189087931, 1189087932, 1189087341 + 100_000_000_000,  # San Martino, Paradiso II: on the map of the season, no groomed band seen
             1004687898,  # San Martino, Larici: its line is only roughly known
             639915753}  # ski way from Kreuzbergpass to Signaue: not on the map for 2026/27, but in the operator's live list
# "percorsi non controllati" on the map of the Cortina consortium: links that nobody closes or patrols
UNCONTROLLED = {1498999096 + 100_000_000_000, 852283151, 1016512982, 1016512983, 1016512984, 49358888}


def part(way, k):
    """Id of the k-th piece (from 0) of a way that is cut."""
    return way + k * 100_000_000_000


# ---------------------------------------------------------------- cut at these points; then some pieces are left out or turned round
CUT = {
    32196077: [(11.77644, 46.55724)], 32196964: [(11.77644, 46.55724)], 30007267: [(11.74723, 46.53371)],  # Cir - Ria, Tramans
    199413987: [(11.80706, 46.47678), (11.80620, 46.47702)],  # Vernel and Gherdecia
    151999949: [(11.60732, 46.53227)], 32200060: [(11.83604, 46.54822)], 30074464: [(11.90624, 46.56749)],  # Spitzbühl, Frara, Altin
    211197993: [(11.59695, 46.41617)],  # Franzin
    211193214: [(11.59683, 46.41303)],  # Golf I: 43A leaves 43 further down
    1483774499: [(12.09812, 46.39921)], 666433741: [(12.09381, 46.40034), (12.09712, 46.39914)],  # Cornia, and Le Coste, which begins with it
    1225013106: [(11.67041, 46.56858)],  # Ronc - Furdenan: the end belongs to the lift Furdenan
    49248825: [(12.09068, 46.37080), (12.08737, 46.37784)], 1441697391: [(12.08791, 46.38503)],  # Zoldo: 43 and 46 have their top and bottom in common; Casot di Pecol to 40
    1498999096: [(12.09404, 46.53872)], 617939425: [(11.83169, 46.35507)],  # Pié Tofana: only the lower part is not patrolled; Panoramica: flat at the end
    773742064: [(12.36626, 46.69470)], 1231999987: [(12.36054, 46.69694)],  # Kristlerhang and the link to Sexten
    774597932: [(11.68407, 46.84629)], 199276091: [(11.80138, 46.35761)], 553528387: [(11.80564, 46.35317)], 1035806384: [(11.70137, 46.34256)],
    1189087341: [(11.77603, 46.28912)],
    209187035: [(11.76594, 46.54788)],  # Fungeia - Campo Freina
    32146115: [(11.93672, 46.61430)],  # La Crusc 2: the variante leaves it below the station
    30074474: [(11.89928, 46.55029)],  # Braia Fraida - Arlara: its end is the way into 5B
    117078704: [(12.07016, 46.42685)], 677243159: [(12.06817, 46.42796)],  # Forcella Pecol: 25, 26 and 27 change at the fork and at the joint
    374180253: [(12.21550, 46.46414)], 49358892: [(12.10358, 46.52798), (12.10661, 46.53143)],  # Prati at San Vito, the link from Pocol to Socrepes
    1189087931: [(11.77989, 46.28715)],  # Paradiso II and a freeride branch
    778025185: [(12.3557, 46.71901)], 101787484: [(11.59770, 46.83843)],  # Helm: 15a becomes 14 where 13c leaves; Jochtal: 9 ends in 10
    678145046: [(11.73671, 46.68106)],  # Plose: only the arm from Rossalm is red, 12 below it is blue
    52331799: [(11.63450, 46.53411)],  # Bamby: the first metres from the lift are 65 as well
    32212413: [(11.79813, 46.48386)],  # Belvedere: Sass Becè goes on to the foot of Kristiania, Pian Frataces begins there
}
CUT_OFF = {part(211193214, 1),  # 43A over the meadow: not groomed there, see extra_runs.json
           part(32200060, 1),  # Frara below: drawn over a meadow, the run is the way beside it
           1483774499,  # Cornia above: a forest road; the run shares the start of 42
           209187035,  # past the lift Fungeia: level, then uphill, never groomed; one takes the lift, as on the Sellaronda
           part(1035806384, 1), 1189087341}  # dead end at Lusia; "Tiri Skiweg", not groomed
TURNED = {774597932}  # Nesselwiese starts at the lift, its first piece was drawn uphill

# ---------------------------------------------------------------- redrawn along the groomed slope: way: (from this point, to this point, new line); None = its end
MOVED = {
    1580241667: (None, (11.94688, 46.75222), [  # Lumen
        (11.94571, 46.7488), (11.94557, 46.74909), (11.94537, 46.74948), (11.94521, 46.74989), (11.94517, 46.7503), (11.9452, 46.75071), (11.94527, 46.75108), (11.94528, 46.75131),
        (11.94541, 46.75154), (11.9457, 46.75174), (11.9461, 46.7519), (11.9466, 46.75202)]),
    1580244396: ((11.97424, 46.74545), None, [  # Dolomiti
        (11.97514, 46.74577), (11.97586, 46.74601), (11.97636, 46.74623), (11.97686, 46.74643), (11.97721, 46.74665), (11.97746, 46.7469), (11.97761, 46.74714), (11.97775, 46.74736),
        (11.978, 46.74751), (11.97829, 46.74757), (11.97864, 46.74751), (11.979, 46.74734), (11.97936, 46.74719), (11.97979, 46.74707), (11.98021, 46.74702), (11.98057, 46.74712), (11.98082, 46.74728)]),
    1319731601: (None, None, [  # Weiden
        (11.952, 46.74827), (11.95112, 46.74851), (11.95, 46.74852), (11.94933, 46.749), (11.94887, 46.7493), (11.94853, 46.74955), (11.9482, 46.74989), (11.94767, 46.75014),
        (11.94727, 46.75035), (11.9468, 46.75055), (11.94633, 46.75069), (11.94607, 46.7509), (11.94573, 46.751), (11.94527, 46.75108)]),
    773742066: (None, None, [  # Moos - Sexten
        (12.38493, 46.68808), (12.38429, 46.68798), (12.3838, 46.68785), (12.38336, 46.68783), (12.38259, 46.68798), (12.38215, 46.68823), (12.38143, 46.68855), (12.38105, 46.68889),
        (12.38061, 46.68915), (12.38006, 46.68927), (12.37923, 46.68957), (12.37863, 46.68998), (12.37808, 46.6901), (12.37764, 46.68983), (12.37698, 46.68949), (12.37665, 46.68915),
        (12.37637, 46.68893), (12.37577, 46.68887), (12.375, 46.68893), (12.37434, 46.68911), (12.37384, 46.68942), (12.37335, 46.68987), (12.3728, 46.6904), (12.37231, 46.69089),
        (12.37186, 46.69115), (12.37137, 46.69125), (12.37082, 46.69132), (12.37051, 46.69159), (12.37043, 46.6917)]),
    245599362: (None, None, [  # Kameriot
        (12.16664, 46.70112), (12.16585, 46.70135), (12.16483, 46.70126), (12.16382, 46.70112), (12.1628, 46.70103), (12.16178, 46.70089), (12.16094, 46.70073), (12.1603, 46.70066), (12.16025, 46.70046)]),
    30074436: (None, None, [  # Roby
        (11.9063, 46.55373), (11.90641, 46.55384), (11.90574, 46.55413), (11.90498, 46.55459), (11.9042, 46.55507), (11.9035, 46.55536), (11.90288, 46.55552), (11.90225, 46.55571),
        (11.90163, 46.55592), (11.90106, 46.55614), (11.90069, 46.55631), (11.90031, 46.55648), (11.90007, 46.55665)]),
    52331807: ((11.654, 46.55658), None, [  # Mezdí - Sanon 1 and its western arm
        (11.65441, 46.55636), (11.65495, 46.55603), (11.65544, 46.55576), (11.65593, 46.55559), (11.65636, 46.55542), (11.65679, 46.55536), (11.65733, 46.55551), (11.65777, 46.55557),
        (11.6582, 46.55542), (11.6587, 46.55496)]),
    1491357903: (None, None, [
        (11.65544, 46.55576), (11.65522, 46.5555), (11.6549, 46.5552), (11.65419, 46.55472), (11.65387, 46.55449), (11.6536, 46.55416), (11.653, 46.55371), (11.6515, 46.55281), (11.65004, 46.55181)]),
    814916730: (None, None, [  # Bamby
        (11.6345, 46.53411), (11.63457, 46.53403), (11.63489, 46.53336), (11.63528, 46.53296), (11.63579, 46.53248), (11.63618, 46.53199), (11.63656, 46.53159), (11.63708, 46.53124), (11.6376, 46.53108)]),
    1312391169: (None, None, [  # Mezdí
        (11.6587, 46.55496), (11.65901, 46.55488), (11.65945, 46.55464), (11.65993, 46.55431), (11.66048, 46.55402), (11.66102, 46.55378), (11.66156, 46.55349), (11.66199, 46.55311),
        (11.66243, 46.5527), (11.6628, 46.55229), (11.66323, 46.55103)]),
    255159938: (None, None, [  # Laurin - Panorama
        (11.62042, 46.52739), (11.62051, 46.52735), (11.62064, 46.52738), (11.62072, 46.52745), (11.62158, 46.52843), (11.62168, 46.52933), (11.62235, 46.5306), (11.62289, 46.53161),
        (11.6236, 46.53215), (11.62436, 46.53268), (11.6247, 46.5335), (11.62487, 46.53412)]),
    1498999097: ((12.10524, 46.53531), None, [  # Col Taron: went straight through a gully; along the snow on the Sentinel-2 picture of 7 April 2026
        (12.10609, 46.5353), (12.1072, 46.5355), (12.10807, 46.53542), (12.10853, 46.53506), (12.10901, 46.53457), (12.10911, 46.53418), (12.10895, 46.53398)]),
}
# a way that goes on at its first (0) or last (-1) point, and one that ends earlier, at the point where it reaches the next run
LONGER = {(101787951, 0): (11.78108, 46.8372)}  # Terenten starts at the lift
SHORTER = {106092160: ((11.94560, 46.74881), (11.94571, 46.7488))}  # Kronplatz run 2 ran on top of run 1 for 220 m
# places where runs cross or meet on the same snow without a common point in the map data
MEET = [((11.94571, 46.7488), [106096081]), ((12.40837, 46.5517), [374172316, 374172311]), ((12.1103, 46.5356), [243086805]), ((11.79611, 46.485), [135176811]), ((11.91921, 46.55598), [209187049])]

# ---------------------------------------------------------------- Kronplatz lifts 100 and 101 change at the new middle station (1500 m) since 2025
LIFT_CUT = (29188093, 103583675, (11.94839, 46.75801), "4:42", "5:36")  # lower lift, upper lift, station, minutes of both

# ---------------------------------------------------------------- numbers, names, colours and official records
# ways: ref, name, d (1 blue, 2 red, 3 black), rec (official record, "" = none; two = only believed when both agree), "" clears a number or name.
# sure: this colour is on the operator's current map and fits the terrain, although another source is harder.
# Dolomiti Superski's own map and app are the reference: where a run has a record, its colour and number are taken from there (build_graph.py), and these names too.
# Only names that mean another thing are listed, not other spellings of the same word.
OFFICIAL_NAMES = {
    "3_1764579938": "Pre dai Corf - Gran Risa", "3_215736": "Pralongiá - San Cassiano", "12_6550896": "Fernazza", "7_182959": "Helm - Stiergarten", "7_84479488": "Stiergarten - Sexten",
    "7_182962": "Hahnspiel-Eck Variante", "7_183112": "Hasenköpfl", "7_301106": "Kids Race", "7_301102": "Verbindung Helmjet", "5_182283": "Variante Collegamento Paolina",
    "8_184932": "Raccordo Agnello - Tresca", "8_30206983": "Skiweg Scoiattolo", "8_184931": "Variante Muro Agnello", "11_86608": "Le Cune", "11_86606": "Direttissima", "11_186580": "Col Margherita - Lago Cavia",
    "11_187462": "Raccordo Ciadin - Costabella", "11_86618": "Raccordo Costabella - Ciadin", "11_186573": "Panoramica", "9_216284": "Tognola 3", "9_216282": "Tognola 1", "9_216283": "Tognola 1",
    "4_216225": "Al Sole - Mezdì", "4_2857459": "Spitzbühl 4", "4_216211": "Spitzbühl 3", "7_183132": "Skiweg Unesco", "7_183134": "Popera", "7_1764755370": "Skiweg Kreuzbergpass - Signaue",
}

RUNS = []


def run(*ways, **what):
    RUNS.append((ways, what))


# Val Gardena, Alpe di Siusi
run(49067235, d=2, rec="")
run(658691911, d=3, rec="4_216141")  # the official app draws the blue record here; it drops 52 m in 134 m and is black in OpenStreetMap: stays black
run(32196077, part(32196964, 1), 1484632637, name="Cir - Ria", d=2, rec="4_216195")
run(1484632008, oneway="no")  # 9 m between Vallelunga and Risaccia
run(95423750, d=2, rec="4_216112")
run(1213013918, d=1, sure=True)
run(part(30007267, 1), 1213884862, name="Tramans", d=1, sure=True)
run(550253466, 1231665956, 32558580, 476048943, ref="")  # the 13 belongs to Cinque Dita in Val di Fassa
run(52330700, 255038647, 1484636494, ref="")  # numbers that no map of Val Gardena has
run(690227910, d=2, rec="4_216107"); run(42439059, 690193672, rec="4_216110")
run(1483661796, 1491357903, 52331807, ref="43", name="Mezdí - Sanon 1", d=2, rec="4_216155")
run(1483661797, ref="", name="Mezdí - Leo Demetz", d=2, rec="4_216154")
run(150856550, ref="45", name="Leo Demetz - Sanon", d=2, rec="4_216151")
run(151999949, 151999948, ref="3", name="Spitzbühl 3", d=1, rec="4_2857459"); run(part(151999949, 1), ref="4", name="Spitzbühl 4", d=2, rec="4_216211")
run(152014859, ref="80", d=2); run(475848953, ref="83", d=1)
run(150856560, ref="", oneway="no")  # level link at Compatsch, not the black 77
run(684475121, 1225013106, d=2); run(part(1225013106, 1), d=1, sure=True)  # below the top of the lift Furdenan it is the start of its two blue runs
run(795230337, ref="30", name="Florian 1", d=2)
run(1493964378, rec="4_216169"); run(245617426, rec="4_216135")
# Alta Badia
run(part(32146115, 1), ref="53b", name="La Crusc 2 variante", d=2, rec="3_1764579050")  # south of the wooded island: where the official app shows it
run(919755858, 919755859, d=2)  # run 5 is red from Piz Arlara down to 4½
run(48800393, ref="9A", rec="3_215736"); run(923054907, ref="9A", rec="3_609792"); run(1249133105, ref="9A")
run(1365100229, oneway="no")  # flat link between Crep de Mont and Pralongià, 113 m
run(799067931, ref="40", name="Frara", d=1, rec="3_215720")
run(20925989, 25549537, 42324841, 331117758, 919815036, ref="27")
run(1237766482, ref="8C"); run(1318120773, ref="11A"); run(145024396, ref="45", name="Colfosco 2", d=1, rec=""); run(923006220, ref="5", d=1)
run(30074464, ref="17A", d=2, rec="3_1764579938")
# Arabba, Marmolada
run(476057389, 32547910, 32547911, 135176815, 331117757, ref="46", name="Alpenrose", d=1, rec="6_1762759334", sure=True)
run(30075936, d=1, sure=True)
run(48800924, ref="44", name="Raccordo 2")
run(331255735, 570345968, ref="52", name="Campo Scuola", rec=("6_215771", "6_215772"))  # the two records have each other's place, length and height
run(32126293, 923054924, ref="53", name="Val d'Arei", rec=("6_215772", "6_215771"))
run(48800394, ref="27", name="Le Pale"); run(32126482, 388871349, ref="28", name="Variante Le Pale")
run(51997472, 476057387, 1122492145, ref="38", name="Rientro"); run(30074448, name="Incisa"); run(402214944, 1021622348, name="Sourasass")
run(1597387739, 1597387741, ref="60", name="Bellunese")
# Val di Fassa, Carezza
run(98477486, 262804072, 262804075, ref="6b", name="Canazei", rec="5_30122635")
run(32212417, part(199413987, 2), ref="4", name="Gherdecia", rec="5_216019"); run(199413987, part(199413987, 1), 402966412, ref="2", name="Vernel", rec="5_215999")
run(52085632, ref="4b", name="Variante Super Red", d=2, rec="5_30122634"); run(209194340, ref="", name="", rec="")
run(837232178, ref="3")
run(904659816, ref="1", name="Thöni", d=3);  # red on the map and in the record, but 40 % steep over its whole length (124 m on 307 m) and black in OpenStreetMap
run(839380273, ref="9", name="Collegamento Ciampedie - Thöni", d=2, rec="5_74103")
run(261902466, ref="14b", name="Variante Sella Brunech", d=3, rec="5_216065")
run(208093056, ref="10", d=3)
run(211777131, 211777135, 768720617, d=1, rec="5_2639181")
run(211193217, ref="44", name="Verbindung Masarè Hütte", d=2, rec="5_182282")
run(211197991, 211356488, 211356489, 211197994, part(211197993, 1), ref="40", name="Franzin", d=1, rec="5_182279"); run(211197993, ref="40A", name="Variante Franzin", d=1, rec="5_182280")
run(211777137, ref="23", name="Variante Frommer", d=2, rec="5_182270"); run(768720618, ref="23", name="Variante Frommer", rec="5_182270")
run(329615098, ref="23", name="Frommer", d=1, rec="5_1772021256")
run(30804947, 394926962, 394984147, 770721873, ref="24", name="Welschnofen Talabfahrt / Nova Levante", rec="5_1772021482")
# Cortina, Misurina, Auronzo, San Vito
run(767865776, 99343073, ref="44", name="Stries")  # 96 Taiarezze is a run of Auronzo (map of Cortina)
run(1151320643, ref="52", name="Ra Stradèla"); run(32212854, ref="91", name="Raccordo Nuvolau")
run(852283151, ref="", rec=""); run(1498999096, 1498999096 + 100_000_000_000, rec="")
run(211504819, ref="60", name="Faloria Normale", d=2, rec="1_215873")
run(374174790, ref="75", name="Col de Varda", d=2, rec="1_215859")
run(1249130660, ref="12", name="Scoiattoli", rec="1_215913")
run(374172317, ref="94", name="Malòn"); run(851571521, ref="87", rec="1_215872")
# Civetta
run(43117271, ref="", name="Fertazza - Col Fioret", d=1, rec="12_6550896")
run(923054898, 321290563, ref="1", name="Coldai", d=1, sure=True); run(677243158, d=1, sure=True)
run(49248825, part(49248825, 2), rec=("12_187055", "12_6550889")); run(part(49248825, 1), rec="12_187055")  # with two records a run is reported open or closed only while both agree
run(1441697391, ref="", name="Raccordo Casot di Pecol - Lendina", d=2, rec="12_187101"); run(part(1441697391, 1), ref="40", name="Lendina", d=1, rec="12_187051")
run(677243157, ref="36", name="Valgranda", d=2, rec="12_187099"); run(1441697389, ref="40", name="Lendina", d=1, rec="12_187051")
run(666433741, part(666433741, 1), d=1, sure=True, rec=("12_187053", "12_187044"))  # the way down to lift 32 and the common start of 32 and 42
run(part(1483774499, 1), ref="32", name="Cornia", d=1, rec="12_187044")
# Kronplatz
run(106092161, ref="", name="", d=1, rec="")
run(257534201, 886956938, d=1, sure=True); run(245612123, 682011292, d=1)
run(106092207, 106096080, ref="21", name="Gassl", rec="2_3314")
run(498829696, ref="32R", name="Arena Pre da Peres", d=3, rec="2_3338"); run(31724462, 31724461, ref="32", name="Pre da Peres", d=3, rec="2_3337"); run(562020557, 562020555, 106092253, ref="", name="", rec="")
run(52083547, ref="33", name="Rara", rec="2_3339")
run(106092268, 106092183, 106092244, ref="9", name="Furcia"); run(498824547, ref="12", name="Furcia"); run(143758043, 396518253, ref="")
run(886956937, 1358627290, d=3); run(666433740, d=3)  # Ried at its foot, and 2000 at Palafavera from Col di Dof to the drag lift: black on the operators' printed maps
run(1319731601, ref="2D", name="Weiden", d=1, rec="2_1778593431")  # the record is not active yet: it counts as soon as it is
# 3 Zinnen Dolomites
run(1354998822, ref="26", name="Trenker", d=2)
run(539304866, 777529479, ref="11", name="Kristlerhang")  # the red run 11, not the black 11a beside it
run(part(773742064, 1), part(1231999987, 1), ref="7b", name="Verbindung Helmjet", d=1, sure=True, rec="7_301102")
run(1147609542, ref="41a", name="Variante Family Drei Zinnen", d=1, rec="7_301103")
run(784239622, ref="20a", name="Doris II", d=1, rec="7_71823329")
run(245599361, ref="38a", name="Sonnleiten", d=2, rec="7_183151"); run(245599360, ref="38", name="Sonnleiten", d=2, rec="7_183150")
run(776226820, ref="6a", name="Heinrich Harrer", d=1, rec="7_301110")
run(308126717, ref="50a", name="Tre Picchi", d=2, rec="7_183137"); run(1481396361, ref="50", name="", d=1, rec="")
run(231609315, ref="11c", name="Hahnspiel-Eck Variante", d=2, rec="7_182962")
run(782119827, 782119826, 782119828, ref="17", name="Wiese", d=1, rec="7_183114")
run(776226855, ref="5", name="Porzen", d=2, rec="7_183129"); run(1231999993, ref="5a", name="Porzen", d=2, rec="7_301108")
run(639915753, name="Skiweg Kreuzbergpass - Signaue", rec="7_1764755370")
# Obereggen, Val di Fiemme, Passo Oclini
run(1155903390, ref="7", name="Skiweg Reiterjoch", d=1, rec="8_182264")
run(1586452265, ref="30", name="Tresca", d=2, rec="8_184935")
run(1117632994, 1586452267, d=2); run(203462715, d=2); run(1117632995, ref="9a"); run(52026492, 1004689024, rec="8_184930"); run(51646828, 746140006, ref="")
# Alpe Lusia, Bellamonte, San Pellegrino
run(116535416, ref="11"); run(145007898, ref="12"); run(145007908, ref="15"); run(654276409, ref="16"); run(666499600, ref="17"); run(654262613, ref="18")
run(199070681, 198760127, ref="30", name="Le Buse - Molino", rec="11_186577")
run(664516012, rec="11_86627")
run(617939425, ref="26", name="Panoramica", d=2); run(part(617939425, 1), ref="26", name="Panoramica", d=1, sure=True)
run(198760139, 1591940136, d=1)  # level ground between the stations at Le Buse
run(913615150, ref="54", name="Gigante Funpark", rec="11_86633"); run(913615878, ref="63", name="Rabbit Skicross", rec="11_86626")
run(145007886, d=1)
run(part(199276091, 1), ref="31a", name="Raccordo Zingari - Lago Cavia", d=2, rec="11_1768314216")
run(199070679, 1011504751, ref="31", name="Raccordo Pradazzo - Zingari", rec="11_186578")
run(553528387, ref="21", name="Zingari", d=2, rec="11_1701938452")
# San Martino, Passo Rolle
run(665319651, name="Segantini", d=1, rec="9_216279"); run(202673297, name="Raccordo Ferrari", d=1, rec="9_2813810")  # as the official app shows them; the rest of the second is in extra_runs.json
run(1024634309, ref="6", name="Ferrari 1", d=1, rec="9_216266"); run(202673289, ref="7", name="Ferrari 2", d=1, rec="9_216267")
run(part(1189087341, 1), ref="10", name="Paradiso II", rec="9_216270")
run(60638438, ref="31", name="Col Verde", d=1, rec="9_216259")
run(58178113, ref="24", name="Tognola 3", d=2); run(58178101, 58178115, 209289249, 58178123, ref="23", name="Tognola 1-3", d=1, rec="9_216286")
run(664691525, ref="5", d=3); run(1004687898, ref="37", name="Larici", d=1, rec="9_1796044513")
# records that were not linked, or linked with the run in the other direction
run(1483641409, rec="4_216102"); run(30075930, ref="", rec="3_215710"); run(30075928, rec="3_215709")
# Plose, Gitschberg
run(774597932, ref="24", name="Nesselwiese", d=2, rec="10_215936")
run(103429371, ref="", name="Skiweg", d=1, rec=""); run(678145049, ref="2", d=2, rec="10_215965"); run(678145050, ref="2", d=2)
run(772989525, ref="3"); run(678145048, ref="11", name="Pfannspitze"); run(103430648, 48602744, ref="2")
LIFT_TAGS = {152622202: {"aerialway": "magic_carpet"}, 1030955551: {"ref": "204", "name": "Tappeto Buffaure"}, 394926966: {"ref": "405"}, 152010405: {"ref": ""}, 255159945: {"ref": ""}, 152014854: {"ref": ""}}  # the last three carried the number of a run
# names on the operators' maps, by official record; "" clears a number on which the sources contradict each other
LIFT_NAMES = {"7_535": dict(n="Hawaii"), "7_552": dict(n="Rotwandwiesen"), "2_289": dict(n="Terenten"), "7_560": dict(n="Waldheim I"), "7_561": dict(n="Waldheim I/bis"),
              "10_725": dict(n="Lüsen", ref="701"), "11_661": dict(n="Molino - Le Buse")}

LIFT_NUMBERS_CROSSED = {"6_517", "6_520"}  # Cherz I and II stand side by side: the printed maps of Arabba and Alta Badia have 31 and 24, the two records have them the other way round

# Sellaronda, green at Arabba: from the top of Alpenrose (127) over Salere (1) to Pordoi (4) and Arabba Fly, as skied; the OpenStreetMap relation goes back down to the foot of the same lift
TOUR = {"ccw": dict(add=[476055691, 48798843], drop=[331117757, 135176815])}

# Read frame by frame on the maps of Dolomiti Superski and of the valleys (222 frames, 29 December 2026)
run(part(30074474, 1), oneway="no"); run(30074434, 30074445, 30074446, 569108642, 799067932, ref="46", name="Colfosco 2", d=1, rec="3_215705"); run(923006225, 923054910, ref="14")
run(209187049, d=1); run(30075933, 673429273, 673429274, ref="51")
# printed harder than the one colour of the record: the harder one stays
run(145024395, d=2, name="Frara II", rec="3_1760446385"); run(331286534, d=2); run(52460059, d=2); run(374172316, 374172317, 374172318, 374172319, d=2); run(198760127, d=3)  # upper Frara, Rutort, Variante Avoie, Auronzo 93, 94 and 96, upper Le Buse - Molino
run(476055692, ref="5", name="Sourasass", d=3); run(1236092352, 31261451, d=2)  # Portados; the two links between Corno Nero and La Rocca
run(117078704, ref="25", name="Forcella Pecol", d=1, rec="12_6550907"); run(part(677243159, 1), ref="26", name="Forcella Pecol 2", d=1, rec="12_6550906")
run(76449322, rec="12_187057")  # Cristelin 1
run(52331799, ref="65", name="Bamby - Euro", d=1, rec="4_216079")
run(151422773, name="Sasso Levante", rec="4_612313")  # the northern of the two along the lift, Martinelli is the southern one (official app)
# Seen in the official app (29 December 2026) and on the printed map: 8 runs north of the gondola Belvedere, 7 south of it
run(47375296, 29550590, ref="8", name="Belvedere", rec="2_3284"); run(668347863, 466119422, ref="7", name="Belvedere", rec="2_3283")
run(part(374180253, 1), ref="", name="Prati", d=1, rec="1_1703176754"); run(part(49358892, 1), 1151018991, ref="", name="Collegamento Pocol - Socrepes", d=1, rec="1_1673337769")
run(32212413, 135176811, ref="1", name="Sass Becè", d=2, rec="5_216061"); run(199413986, 52037873, 674493145, d=2)  # Belvedere; the links at the top of lift 108 and from Rodella to Gabia are printed red
run(1231999988, 1231999989, ref="50", name="Campo", d=1, rec="7_1669967957"); run(245610110, ref="II", name="Popera", d=1, rec="7_183134")  # blue from the top stations of Col d'la Tenda and Kreuzberg
run(1231999984, 778025185, ref="15a", name="Übungslift", d=1, rec="7_301095"); run(778025177, ref="15b", name="Übungslift II", d=2, rec="7_84479489"); run(245598089, ref="26a", name="Trainingspiste Trenker", d=2, rec="7_183144")
run(part(101787484, 1), ref="10", name="Seepiste", d=1, rec="10_215976"); run(678145046, ref="12A", name="Familienabfahrt", d=2, rec="10_215944"); run(245614434, 249373839, d=2)  # Jochtal; Plose from Rossalm; Filler, both printed red
run(1189087931, 1189087932, part(1189087341, 1), ref="10", name="Paradiso II", d=2, rec="9_216270", groomed=True)

# lifts paired with the record of their neighbour: way: record
LIFT_RECORDS = {20812392: "6_520", 20812393: "6_517",  # Arabba, Cherz I (4 seats, 928 m) and Cherz II (2 seats, 846 m): the numbers in the two records are crossed, name, seats, length and heights are not
                58178103: "9_643"}  # San Martino, Coston: the half that goes up from Valcigolera

# ---------------------------------------------------------------- short ways on foot that the map data misses: from, to, difficulty limit (0 = on foot), both directions
JOINTS = [
    # Jochtal (1375 m) and Schilling (1372 m) start next to each other (records lift 10_736, 10_741)
    ((11.62105, 46.85056), (11.62240, 46.85058), 0, True),
    # Stations beside a run that starts or ends a few steps away: found by comparing with a second, independent planner on 2026-12-28, each checked on the map
    ((11.72277, 46.42892), (11.72271, 46.42907), 0, False), ((11.72277, 46.42892), (11.72254, 46.42900), 0, False),  # Buffaure: end of 2A, start of 4
    ((11.72788, 46.59356), (11.72777, 46.59384), 0, False), ((11.72529, 46.59928), (11.72505, 46.59885), 0, False),  # Catores: Curona to the lift, lift to Monte Fermeda
    ((11.77424, 46.55650), (11.77369, 46.55615), 0, False), ((11.77425, 46.55655), (11.77369, 46.55615), 0, False),  # Risaccia I and II: Pista del Lupo
    ((11.73679, 46.56558), (11.73620, 46.56550), 0, True),  # Gardena Ronda Express: Col Raiser - Plan de Tieja
    ((12.37053, 46.69146), (12.37051, 46.69159), 0, False),  # Moso: the flat first metres of Bruggerleite
    ((12.04438, 46.41223), (12.04453, 46.41258), 0, False),  # Alleghe: Baby chairlift
    ((11.88715, 46.53604), (11.88748, 46.53589), 0, True),  # Crep de Mont: across the road to the flat way to Pralongià
    ((11.82188, 46.27188), (11.82151, 46.27167), 0, False),  # Rosetta: Col Verde
    ((11.90531, 46.58436), (11.90530, 46.58413), 0, False),  # Col d'Altin
    ((12.22329, 46.46473), (12.22404, 46.46547), 0, False), ((12.22291, 46.46449), (12.22329, 46.46473), 0, False),  # San Vito: end of Bianca and Tambres to San Marco
    ((11.94929, 46.75807), (11.94839, 46.75801), 0, False),  # Kronplatz: end of the blue 0 to the new middle station
    ((11.65967, 46.81428), (11.65921, 46.81407), 0, False), ((11.66044, 46.81445), (11.65967, 46.81428), 0, False),  # Brunner Huber to Pobist
    ((11.58933, 46.44467), (11.58942, 46.44538), 0, False),  # Frommeralm: Nani Lift to the cable car to Tires
    # Found by the second reading of the map, on aerial photos and the printed maps
    ((11.74068, 46.54277), (11.74144, 46.54301), 0, True),  # Sochers: stations 17, 18 and 19 stand together
    ((11.75862, 46.55134), (11.75880, 46.55124), 0, False),  # Terza Punta from the top of its own lift
    ((11.79611, 46.48407), (11.79611, 46.48500), 0, False), ((11.79611, 46.48500), (11.79555, 46.48519), 0, False),  # Pecol: end of 4b to lift 106
    ((11.62302, 46.54380), (11.62301, 46.54465), 0, True), ((11.62400, 46.54467), (11.62301, 46.54465), 0, True),  # Compatsch: Panorama and 63 to Euro
    ((11.72251, 46.43048), (11.72262, 46.43070), 0, False),  # Buffaure: to the gondola down
    ((11.63708, 46.53124), (11.63701, 46.53099), 2, False),  # Bamby: to the carpet up to Paradiso
    ((11.76931, 46.44019), (11.76927, 46.43946), 0, True),  # Ciampac: valley stations of 134 and 136
    ((11.75167, 46.50210), (11.75240, 46.50229), 0, False),  # Col Rodella: to the gondola to Pradel
    ((11.91922, 46.55608), (11.91921, 46.55598), 0, False),  # La Fraina: from 23B to the link to Ciampai
    ((12.40951, 46.55164), (12.40950, 46.55173), 0, True),  # Auronzo: Fedo and A. Tomba
    ((12.04116, 46.41318), (12.04080, 46.41298), 0, False),  # Alleghe: Piani di Pezze, to the gondola down to the lake
    ((12.04397, 46.41187), (12.04438, 46.41223), 0, False),  # Alleghe: back to the Baby chairlift
    # Found on 2026-12-28 by comparing the steps of some 230 journeys with those of the operators' own app, each checked by two readers on aerial photos, heights and printed maps
    ((11.90672, 46.55344), (11.90630, 46.55373), 0, False),  # Pralongià: from the top of La Brancia across the yard to 19 Roby
    ((11.88961, 46.53619), (11.88888, 46.53613), 0, False),  # Corvara: from 8 across Strada Planac to the bridge to Crep de Mont
    ((11.77768, 46.24110), (11.77712, 46.24128), 0, True),  # Tognola: across the square to 25 Rododendro
    ((11.54122, 46.34220), (11.54086, 46.34238), 0, True), ((11.54106, 46.34191), (11.54086, 46.34238), 0, True),  # Pampeago: Latemar and Monte Agnello face each other at the end of the road
    ((11.54278, 46.34957), (11.54288, 46.34940), 0, False), ((11.54188, 46.34994), (11.54223, 46.34986), 0, False),  # Pampeago pass: across the yard to the run down to Pampeago
    ((11.57879, 46.34093), (11.57840, 46.34056), 0, False),  # Gardonè: from the nursery lift to the gondola down
    ((11.45298, 46.34584), (11.45421, 46.34650), 1, True),  # Passo Oclini: Corno Bianco - Corno Nero, south of the hotel, on the registered ski surface
    ((11.45131, 46.34889), (11.45150, 46.34761), 2, False),  # Passo Oclini: from 89 down the bowl to the pass
    ((11.80099, 46.48241), (11.80042, 46.48260), 2, False),  # Belvedere: from the end of Sass Becè to Gherdecia
    ((11.76369, 46.55770), (11.76375, 46.55794), 0, False),  # Selva: from Larciunei to Mickey Mouse
    # Read on the official maps on 2026-12-29
    ((11.87974, 46.54479), (11.87911, 46.54419), 0, True),  # Boconara: 5 comes in at the top of Costes da l'Ega and goes on to Capanna Nera; some metres up, on foot
    ((11.78353, 46.37899), (11.78172, 46.37938), 1, False),  # Passo San Pellegrino: on the level from the foot of the drag lift to that of Campigol
    ((11.60594, 46.83815), (11.60636, 46.83829), 1, False),  # Jochtal: Seepiste to the foot of Hinterberg
    ((11.71011, 46.68497), (11.71088, 46.68357), 1, False),  # Kreuztal: from the gondola past the huts to Palmschoss
]
# longer ways on foot with their bends, both directions
WALKS = [
    [(11.78779, 46.29264), (11.78782, 46.29330), (11.78788, 46.29362), (11.78814, 46.29375)],  # Passo Rolle: from the end of Fiamme Gialle to the top stations of Cimon and Ferrari, five metres up
    [(11.58904, 46.44405), (11.58932, 46.44235)],  # Frommer Alm: on the level from the stations to the start of the run down to Nova Levante
    [(11.54759, 46.35065), (11.54741, 46.35073), (11.54728, 46.35075), (11.54689, 46.35082), (11.54682, 46.35090), (11.54669, 46.35092), (11.54640, 46.35102), (11.54608, 46.35120),
     (11.54602, 46.35127), (11.54592, 46.35132)],  # Latemar: winter trail from the top of gondola 17 past the Ganischgeralm to run 22, as drawn on the operator's map
    [(11.78570, 46.29659), (11.785598, 46.296494), (11.785465, 46.296274), (11.785365, 46.295998)],  # Passo Rolle: across the road of the pass and past the car park, half way down the Raccordo Ferrari
    [(11.78843, 46.48093), (11.78867, 46.48094), (11.78926, 46.48061), (11.78964, 46.48053), (11.78959, 46.48036)],  # Pecol: stations 101, 102 and 104
    [(11.76316, 46.55324), (11.76341, 46.55300), (11.76345, 46.55277), (11.76346, 46.55247), (11.76348, 46.55210), (11.76368, 46.55211), (11.76368, 46.55207), (11.76365, 46.55193),
     (11.76369, 46.55194), (11.76378, 46.55213), (11.76380, 46.55221), (11.76386, 46.55236), (11.76385, 46.55250), (11.76393, 46.55250)],  # Selva: from the ski way through the village, up the steps by the footbridge, to Costabella
    [(11.77219, 46.44660), (11.77210, 46.44654), (11.77180, 46.44635), (11.77167, 46.44619), (11.77154, 46.44606), (11.77131, 46.44599), (11.77106, 46.44597), (11.77074, 46.44597),
     (11.77048, 46.44594), (11.77019, 46.44610)],  # Ciampac: from the cable car along the road to Delle Baite
    [(11.71328, 46.55123), (11.71310, 46.55139), (11.71296, 46.55149), (11.71292, 46.55160), (11.71283, 46.55173)],  # Monte Pana: from Puntea round the hotel to Cendevaves
    [(11.76375, 46.55794), (11.76397, 46.55800), (11.76420, 46.55821)],  # Selva: from Mickey Mouse to the way to Cadepunt
]

# ---------------------------------------------------------------- names, used by names.py when everything else is done
# wrong or translated word for word in OpenStreetMap, not used by the operators (their lists in Italian, read 2026-12-29): new name, and the old one if the search shall still find it
NAMES = {
    "Übungslift - Esercizio di sollevamento": ("Übungslift", None),  # "weight-lifting exercise"
    "Hahnspiel - Gallo": ("Hahnspiel", None), "Querfahrt - Attraversamento": ("Querfahrt", None), "Schönboden - Giogo Bello": ("Schönboden", None),
    "Pfannspitz Gablervariante - Variante di Monte Fana Monte Forca": ("Pfannspitz Gablervariante", None),
    "Stiergarten - Orto del Toro": ("Stiergarten", "Orto del Toro"),  # name of the first years, given up
    "Welschnofen Laurin 1 - Nova Levante Laurino 1": ("Welschnofen - Frommer Alm", "Welschnofen Laurin 1 - Nova Levante Laurino 1"),  # Laurin 1 and 2 are the two lifts above it
    "Camp Scuola Ciampediè": ("Campo Scuola Ciampedie", None), "Pra' di guardiani": ("Pra dei Guardiani", None), "Hahnspielhuette": ("Hahnspielhütte", None), "Col Alta - Braia Fraida": ("Col Alt - Braia Fraida", None),
    "Collegamento Cb. Alleghe -Piani Pezzè": ("Collegamento cab. Alleghe - Piani Pezzè", None),
}
# German names shown on the map and what the official record calls the same lift or run in Italian (Open Data Hub, titles read one by one on 2026-12-29); never our own translation
ITALIAN = {
    "Seiseralmbahn": "Siusi - Alpe di Siusi", "Tiers am Rosengarten - Frommeralm": "Tires", "Dorflift Kastelruth": "Skilift Castelrotto", "Dorfabfahrt": "Skilift Castelrotto", "Welschnofen - Frommer Alm": "Nova Levante - Malga Frommer",
    "Welschnofen Talabfahrt / Nova Levante": "Nova Levante", "König Laurin": "Re Laurino", "Verbindung Tschein": "Variante Tschein", "Skiweg Messnerjoch": "Pista di collegamento Messnerjoch",
    "Verbindungspiste - Sella Brunech": "Pista di collegamento - Sella Brunech", "Dantercepies-Verbindung": "Dantercepies - collegamento", "Hexe - Puflatsch long": "Strega - Puflatsch lunga",
    "Randötsch links": "Randötsch a sinistra", "Lüsen": "Luson", "Hasenköpfl": None, "Collegamento Ronc - Furdenan": None,  # None: "Elmo" and "Verbindung Pilat - Furdenan" in OpenStreetMap are not the Italian names
    "Helm - Stiergarten": "Monte Elmo - Stiergarten", "Stiergarten - Sexten": "Stiergarten - Sesto", "Kristlerhang": "Kristlerhang - Sesto", "Hahnspieleck Var.": "Hahnspieleck - Sesto", "Raut Vierschach": "Raut Versciaco",
    "Verbindung Helmjet": "Connection Helmjet", "Moos-Sexten 41c": "Moso - Sesto", "Variante Family Drei Zinnen": "Variante Family Tre Cime",
}
used = set()  # filled by names.py: an entry that fits nothing any more stops the build
