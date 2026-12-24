# Indian Railways: The Ultimate Journey — guide for Claude Code

A browser 3D train simulator of Indian Railways (Three.js r160, plain ES modules, no bundler).
Owner: Sonam Kumari (Sona). Everything the game needs is in `www/` and runs offline.

## Run, test, ship
- Play: `Play Indian Railways.bat` (Windows) or `npm run serve` → http://localhost:8080 (any static server on `www/` works).
- Desktop app on the NVIDIA GPU: `Play Indian Railways (NVIDIA app).bat` or `npm start` (Electron, forces the high-performance GPU).
- Tests: `npm test` (= `node scripts/test-network.mjs`: 150-station graph, journey planner, dispatcher safety, PA, station builds). Must print `ALL TESTS PASSED!`.
- Dev build flag: `www/js/build.js` (`DEV = true` unlocks everything, separate save slot). `npm run dev-build` / `npm run public-build`.
- Windows EXE: `npm run exe` → `release/`. Android APK: see README (Capacitor 8, `npm run apk`).
- No build step: edit files in `www/` and refresh the page. The local server sends no-cache headers.

## Map of the code (www/js)
- `main.js` — app shell: menus, settings (Graphics: preset, battery saver, frame-rate limit, FPS counter F3), HUD, session start/end, render loop, adaptive quality.
- `game/` — `session.js` (one drive: physics, stops, guidance, sound inputs), `train.js` (TrainOnTrack, physics), `stopping.js` (precision stop plans → `session.stations[i].plan`), `trackGuide.js`, `audio.js` (procedural train sound engine), `AnnouncementManager.js` + `paServices.js` (station PA, clips in `www/audio/pa`), `gfx.js` (quality presets, GPU detection, `batteryCap`), `adaptive.js`, `perf.js` (F2 overlay), `missions.js`, `RoutePlanner.js`, `save.js`.
- `rail/` — `network.js` (track graph, signals, interlocking, tokens), `traffic.js` (TrainTrafficManager: AI trains, dispatcher, platform halts ≤ 60 s, red-signal watchdog, coach guidance boards `updateCoachBoards`).
- `world/` — `world.js` (chunk streaming, near-only LOD), `route.js` (routes, stations, bridges, rivers), `station.js` + `stationkit.js` (station buildings, platforms, CGS coach boards `api.cgs`, boarding `api.board/endBoarding`), `track.js`, `terrain.js`, `nature.js` (ground, trees, crops), `forest.js` (forests by region: which trees, how thick, wild or in rows), `tunnel.js` (tunnel bore, portals, cuttings, light inside), `foliage.js` (leaf and grass textures and materials, wind, train slipstream), `horizon.js` (distant hills), `look.js` (film tone curve, natural greens), `photo.js` (photo textures from `assets/tex`, `weather()` for painted and concrete surfaces), `wild.js` (feeding birds, butterflies, fireflies, leaves, dust), `cityPlan.js` (how far every city reaches along the line, where its flyovers and raised road stand: `st.zone`), `city.js` (the old town round the station), `suburb.js` (the suburbs beyond it, built in pieces ahead of the train), `flyover.js` (road bridges over the line, raised roads, and the road surface traffic drives on), `footbridge.js` (station footbridges), `stationYard.js` (railway land round a station: car park, stands, offices, quarters, yards, garden), `cityStyles.js` (what each city, state and village looks like, researched), `buildings.js` (`Builder` and the house types), `landmarks.js` (shrines, city icons, village houses), `facades.js` (one material and texture array for all walls, roofs and shop signs), `features.js`, `sky.js`, `vehicles.js`, `life.js`, `creatures.js`, `env/`.
- `trains/` — `database.js` (TRAINS, FORMATIONS, buildConsist), loco models (`wap7.js`, `wap5.js`, `wag9.js`, `wag12b.js`, `wdm3a.js`, `wdg4.js`, …), `coaches.js`, `lhb.js`, `vandebharat.js`, `wap7hs.js`, `wap7ad.js` and `wap5.js` (measured from Sona's drawings of 39112, 37873 and 30022; on the AD and WAP-5 the nose is bent by `bentLoco` in `lib/shell.js` and every fitting is laid on its `skin(y, z)`; AD running gear is dark grey at her wish), furnished driving cabs `vbCab.js` (Vande Bharat), `wapCab.js` (WAP-7HS), `adCab.js` (WAP-7 AD) and `wap5Cab.js` (WAP-5) built from the shared parts in `cabKit.js` (dials, lamps, switches, levers, screens, rain, touch areas; a cab is made by `v.cabKit`, seen only in the cab camera through `TrainOnTrack.showCab`, its controls wired in `session.wireCab`), `memu.js`, `demu.js`, `coachBoards.js`.
- `data/` — `stations.json`, `trains.json`, `corridors.json` and their loaders.

## Rules that matter
- Check the change in a running game (browser console clean) and run `npm test` before committing.
- Don't lower graphics quality to gain speed unless Sona asks; battery-only and low/mobile-only savings are fine. She asked for full detail back on 17 Dec 2026.
- Station halts and red-signal waits must stay under 60 s (`STOP_MAX`, `RED_MAX` in `rail/traffic.js`).
- Sound is fully procedural (`game/audio.js`); avoid hissy white noise and steady pure tones (they read as a fan or a horn).
- Never replace a whole file from an older copy: several tools have worked on this project. Edit the current file.
- Plants never scale up as they come into view: ground cover dissolves in per plant (`updateCover`, `COVER_RANGE`), trees cross-fade one by one (`NearSet`, `TREE_LOD`).
- Forests are the main drawing cost: trees deep in a wood (over 24 m from the line) use the light stand-ins from `WOOD_LOD` of the usual distance, are drawn nearest first, and only shade close by. The first rows stay real trees out to the full range, or they seem to appear right beside a fast train. Stand-ins and real leaves must keep the same colour towards and away from the sun (`woods3` shader, `LEAF_SHINE`). Compare frame time in the Ghats before planting more.
- Cities must look like themselves: heights, walls, colours, roofs and trees come from the city's entry in `cityStyles.js`. Towers only where they really stand (Mumbai first, then Hyderabad, Kolkata, NCR, Bengaluru, Chennai edges); Bihar is two to four storeys of raw brick, Delhi four or five floors. Never give a small town `tower`. A new wall is a new layer in `facades.js`, not a new material. Places in the hill regions that really stand on a plain are level; the ones on a slope are listed in `ON_SLOPE` (`terrain.js`).
- Cities are long: `planCities` sets `st.zone` before anything else is built, joins stations of one metropolis (`METRO`), and moves level crossings, roads and villages out of the built-up area (originals stay in `route._open`). Read extents from `st.zone` / `cityDepth`, never from `st.size`. Ground under a city stays level and gentle, or streets sink into the coarse ground mesh.
- Many parked vehicles go through `parkMany` (`vehicles.js`): full model within about 26 m, light one to 85 m, one simple shape beyond. A full car is 3,200 triangles.
- Footbridges and flyovers stand halfway between two overhead-wire masts, with at least 0.3 m over the wires (`MW` in `track.js`); platform roofs leave `bridgeGap` open for the stairs.
- In a furnished cab a lever's touch area must not cover the buttons behind it as seen from the driver's eye: check that a tap on the middle of every `hit` picks that control (`cabin.pick`).
- Check new geometry on High as well as Medium: only High and Ultra have bloom, which spreads one invalid (NaN) pixel into a big black square. The usual cause is a zero normal on a visible face. `guard()` in `main.js` protects the bloom, but fix the source too.
- Stacked flat parts (roof plates, panels) need at least 1–2 cm between their faces, or they flicker from afar.
- Anything built while driving is a generator that yields often (`buildChunkGen`, `buildStationGen`, `terrainChunkGen`, …): a step longer than a few ms is a visible hitch.
- Realistic look: surfaces use CC0 photo scans in `www/assets/tex` (list every new one in its `CREDITS.md`). `preloadPhotos()` loads the plant atlases before the first world; the painted ones in `foliage.js` are the fallback. Give one texture the same `srgb` setting everywhere, and keep anisotropy low: it was the main cost of the photos.
- Performance: the target laptop has an RTX 5070 Laptop GPU, but browsers default to the Intel UHD iGPU. Use the NVIDIA launcher when measuring.

## History / design notes
Longer notes live in the claude.ai project "Gameeeeeeeeee" (indian-railways/*.md): battery-saver, coach-boards-and-halts, train-sound, performance-audit, station-layout, railway-network, world-clash-fixes, real-trains-and-big-stations.
