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
5. Add names (Hindi, language of the state), sizes and texts to `finish.py`, then `python finish.py ../../www/ <line>`: removes the
   haze picture by picture, evens out pictures of different days, writes the sections and `lines.js` (always for all lines, so keep
   every `work/<line>` folder, or restore them by running the steps again). `notone` rewrites only `lines.js`.

The game side is `www/js/world/real.js`; `industry.js` builds the factories, `greatBridges.js` the Chenab and Anji Khad bridges.
