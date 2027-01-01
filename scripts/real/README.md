# Real lines from map data

Makes `www/assets/real/<id>/*.json` and `www/js/data/real/lines.js`. Needs Python with
`pyarrow rasterio shapely scipy numpy pillow requests mgrs`. Work in an empty folder; everything half-done is kept in `work/<line>/`,
so a run that broke off goes on where it stopped.

1. Add the line to `make_lines.py`: points the way goes through (first and last station, others where a branch could mislead it),
   metres it runs on beyond the ends, ruling grade per mille, two months for the satellite picture.
2. `python make.py <line> rail` joins the track pieces of OpenStreetMap into one line and prints length, tightest curve, grade,
   tunnels, bridges and stations. Read this output: a wrong turn shows at once.
3. `python make.py <line> land far`, then `python make.py <line> land` (or `land <k>` for one section). About 40 s a section of
   12 km: heights (Copernicus 30 m), land cover (ESA WorldCover 10 m), satellite colours (Sentinel-2 10 m), buildings, places,
   industrial areas, roads, water and how each road meets the railway.
4. `python make.py <line> sat all` fetches the pictures again in better quality (needed where they were hazy).
   `python make.py <line> ponds` adds the ponds the map does not know (from the land cover, and those in `drawn.json`); run it once, after `land`.
5. Add names (Hindi, language of the state), sizes and texts to `finish.py`, then `python finish.py ../../www/ <line>`: removes the
   haze picture by picture, evens out pictures of different days, writes the sections and `lines.js` (always for all lines, so keep
   every `work/<line>` folder, or restore them by running the steps again). `notone` rewrites only `lines.js`.

6. Roads and stations, both from the Overture tables (`segment`, `infrastructure`, and the station buildings out of `building`; cut to
   the box of the line). Needs `numpy scipy shapely pyarrow`. First the stations, because they move the track a little:
   `python stations.py <line> segments.parquet infrastructure.parquet buildings.parquet > <line>.sta.json` for every line, then
   `python stations.py write *.sta.json`: number of tracks, middle and length of the platforms and side of the building go to
   `lines.js`; platforms, footbridges, sidings and the sideways shift of the tracks to `data/real/stationRail.js`. Published numbers
   of platforms are in `HAND`. (The two lines of Bihar keep their own `biharRail.js`.)
   Then `node frame.mjs <line> > frame.json` (the finished track with gates, bridges, stations) and
   `python roads.py <line> frame.json segments.parquet skip/<line>.json`: only roads that lead somewhere, each one smooth curve ending
   on the road it meets. Check with `node ../audit-roads.mjs <line>`: loose ends, pinched bends and steps within 600 m of the
   track. What it finds can be added to `skip/<line>.json` ([class, x, z]).
   Then `node frame.mjs <line> > frame.json` once more and `python gates.py <line> frame.json`: every road runs straight and nearly
   square over the tracks and under the bridges, clear of masts and signals; a second time with a new frame and `--again` for the few
   that slant. One line after the other, they all write `lines.js`. Check with `node ../audit-gates.mjs`. Last of all `python banks.py <line> frame.json`:
   lanes that OpenStreetMap draws in the middle of a canal move onto its bank (`flooded` in `audit-roads.mjs` must stay 0). Then `python spans.py ../../www`: railway bridges where
   canals really cross (check: `node ../audit-water.mjs`), again after every `finish.py`. The very last one is `node across.mjs`:
   three lanes that bent in the middle of their bridge go straight across, and two canals meet below the track where the map leaves out a culvert, and one drawn much wider than its bridge gets its true width. Run steps 5 and 6 in this order: `finish.py` writes the
   raw roads and stations again.

Reading a satellite picture: Esri allows drawing from World Imagery inside its own apps and sharing the drawing, never the picture
(see `www/assets/real/CREDITS.md`). What was read there is kept in `drawn.json` (kilns, landmarks, ponds) and in `MORE` in `finish.py`
(side of the station building, number of footbridges, plain platform roofs). Google, Apple, Bing and Bhuvan do not allow it.

## Holes in the satellite pictures
A tile that did not arrive, or the empty half beside the edge of a satellite's track, leaves black land; a cloud leaves white land. Look for both after
every new line: `python patch.py ../../www <line> check` counts the dots, and `LIST=1 python patch_towns.py ../../www <work folder of town_map.py>` lists
the stations. `python patch.py ../../www <line> near far` mends them from the clearest pictures of four years without touching the rest: only the broken
dots of the near pictures are replaced, the far picture is laid new, and both take the colours of the good land of the same line (`HAZY` names a line
whose end lies under cloud). `python patch_towns.py ../../www <work folder>` does the same for stations, and needs their frames (`<CODE>.json`).

# Stations of the classic lines and the All-India network

`pins.json` holds the position of all 392 stations, `platforms.json` the real number of platforms with its source (`platforms.py` writes it into
`www/js/data/stations.json`). `fetch_india.py` and `fetch_rail.py` fetch the map tables, `town_map.py` lays the map
round each station out along its railway, `town_land.py` adds heights, land cover and colours, `pack_towns.py` writes
`assets/real/towns/p*.json` and `data/real/towns.js`. `edges.mjs` lists the pairs of neighbours and `film.py` writes `film.json`: the land beside
the true railway between them. Changed a pin? Make that station's map again, then `pack_towns.py` and `film.py`. Check with
`node ../audit-towns.mjs`. `PLACES` in `town_map.py` adds what lies round the station building (key `p` of a pack: car parks, stands, gardens,
monuments, the building itself); `yards.py` makes the sidings (`towns` for these stations, `lines` for the real lines) and `names.py` the names
on the boards. Paving photos: `scripts/ground/paving.py`; concrete, planks, plaster, steel and tin: `scripts/ground/civil.py`. Colours of the platform roofs are in `data/real/roofs.js`, by hand.

The game side is `www/js/world/real.js`; `industry.js` builds the factories, `greatBridges.js` the Chenab and Anji Khad bridges.

## The road to the station's door
`roads.py` keeps only roads that lead on, so the road that ends in front of a station is lost. `access.py` finds it again: the shortest way
through the whole road network of the map, from the front of the building to a road the game has (or until it is out of sight), never across the rails.
- Real lines: `node access.mjs --places > places.json`, `python fetch_india.py <folder> segment places.json`, `node access.mjs > access.json`,
  `python access.py lines access.json <folder>/segment.parquet > ../../www/js/data/real/ways.js`.
- Classic stations: `DUMP=<dump> node ../audit-towns.mjs` (says where each yard opens and how far a street is), then
  `python access.py towns <dump> <work> <folder>/segment.parquet` writes `<work>/<CODE>_way.json`, and `pack_towns.py` puts it into the packs (key `w`).
  Dump again, `python access.py keep <dump> <work>` and pack once more: the ways the game had to find by itself are then stored too.
Where the map has no such road, or tracks lie between, the game looks for a way itself (`world/way.js`).

Every station must reach a main road (class 0 to 2): `node ../audit-access.mjs real` and `towns [part/of]` count the ones that do not. After all other steps:
- `node hills.mjs [CODE ...]`: hill stations of the classic and network lines. Looks for the way on the finished ground of the game (`climb.mjs`), on both
  sides of the line, builds it and measures walls of earth and dams; the first clean one goes into the packs and the side into `towns.js`. About four minutes for all.
- `node doors.mjs ways [CODE ...]`: the other stations without a way (`WAYS`). `node doors.mjs wide`: lanes on the way to the main road become two lanes wide.
- `node doors.mjs real [CODE ...]` writes `data/real/doors.js` for the real lines (`REAL_WAYS`), `node doors.mjs lanes [line ...]` widens lanes in the sections.
  A road that has become wide and no longer fits past a yard or a track gets its old width back.
- `WHERE=1 node ../audit-roads.mjs <line> > found.txt; node bends.mjs found.txt` rounds bends tighter than the road is wide.
- `node ends.mjs found.txt` (same list) joins road ends that stop short of their junction or run past it.
Then all audits: `audit-roads`, `audit-towns`, `audit-land`, `audit-gates`, `audit-bridges`, `audit-platforms`, `audit-tunnels`, `audit-wires`.
