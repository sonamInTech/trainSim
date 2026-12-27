# Real lines from map data

How `www/assets/real/bhor.json` and `www/js/data/real/bhor.js` were made, for doing the next line. Needs Python with
`pyarrow rasterio shapely scipy pillow requests`; work in an empty folder with a `dl/` folder in it.

1. `overture.py <type> <theme> <west,south,east,north> dl/<name>.parquet <columns>` fetches one kind of map object for a box:
   `segment transportation` (track and roads) to `dl/seg.parquet`, `water base` to `dl/water.parquet`, `building buildings` to
   `dl/bld.parquet`, `infrastructure base` to `dl/infra.parquet`. It takes seconds: only the needed parts of the files are read.
2. `line.py` finds the way through the track pieces from start to end and prints length, tunnels, bridges and where the stations
   lie. Start, end and the pieces to avoid (`ban`) are at the top. Writes `dl/line.npz`, `dl/line.json`, `dl/dem.npy`.
3. `bake.py` works out the level of the rails (never steeper than the ruling grade), reads heights and land cover, turns buildings
   into rectangles and writes the file the game loads, plus `dl/final.json` with the line itself for `js/data/real/<id>.js`.

The game side is `www/js/world/real.js`. A route becomes real with `real: '<id>'` and `line: { step, x, z, y }` instead of `segs`.
