# TrainSimGPT · Madhubani to Patna

Choose **Free roam → Real map**. Drive **Mithila** from Madhubani to Samastipur, then choose **Tirhut** from Samastipur to Patna. The game models the change of direction at Samastipur as two drives. Add `?route=r_mithila` or `?route=r_tirhut` to the game URL to open either setup screen.

Select **Satellite map** to inspect the departure station. During a drive use **Pause → Satellite map** to see the locomotive's position. Pick a station or move the distance slider to browse without moving the train. Select **Train position** to return. The gold line shows the mapped rail alignment, including track beyond the end stations. Distance is measured from the start of that alignment. The map is north-up.

**Google Maps satellite** opens the current map centre in a separate tab. Only that external comparison needs Google Maps. The game uses the [bundled map data](www/assets/real/CREDITS.md) and does not download or store Google Maps images. A local installation can drive offline. The hosted preview still needs its server.

## Accuracy and testing

The comparison uses the inverse projection of [the map exporter](scripts/real/make.py). Its origin is the rounded midpoint of the extremes of the route waypoints. If the waypoints change, regenerate the matching origins in `www/js/world/corridor.js`. The route viewer interpolates the 20 m rail samples. The paused train marker uses the simulated position including lateral track offset.

The 10 m Sentinel-2 imagery and 30 m Copernicus terrain cannot resolve individual rails or facades. Outlines use simplified rectangles. Buildings can be omitted or moved for road and train clearance. Many heights, station layouts, vegetation and building details are inferred. The gold line represents the corridor, not every turnout.

Run `node scripts/test-bihar.mjs` to check station coordinates against the bundled station points and decode all building records. Run `npm test` for traffic, stations and simulation checks.
