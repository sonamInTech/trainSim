# TrainSimGPT · Madhubani to Patna

Choose **Free roam → Real map**. Drive **Mithila** from Madhubani to Samastipur, then choose **Tirhut** from Samastipur to Patna. The game models the change of direction at Samastipur as two drives. Add `?route=r_mithila` or `?route=r_tirhut` to the game URL to open either setup screen.

Select **Satellite map** to inspect the departure station. During a drive use **Pause → Satellite map** to see the locomotive's position. Pick a station or move the distance slider to browse without moving the train. Select **Train position** to return. The gold line shows the playable rail alignment, including track beyond the end stations. Distance is measured from the start of that alignment. The map is north-up.

**Google Maps satellite** opens the current map centre in a separate tab. Only that external comparison needs Google Maps. The game uses the [bundled map data](www/assets/real/CREDITS.md) and does not download or store Google Maps images. A local installation can drive offline. The hosted preview still needs its server.

## Accuracy and testing

The comparison uses the inverse projection of [the map exporter](scripts/real/make.py). Its origin is the rounded midpoint of the extremes of the route waypoints. If the waypoints change, regenerate the matching origins in `www/js/world/corridor.js`. The route viewer interpolates the 20 m rail samples. The paused train marker uses the simulated position including lateral track offset.

The 10 m Sentinel-2 imagery and 30 m Copernicus terrain cannot resolve individual rails or facades. Outlines use simplified rectangles. Buildings can be omitted or moved for road and train clearance. Many heights, station layouts, vegetation and building details are inferred. The gold line represents the corridor, not every turnout.

## Station detail

Use the Aerial camera to inspect a station from above. Drag to rotate and use the wheel or pinch to change altitude. The links can select this view with `&view=aerial`.

Choose **Entrance** with the camera button, or add `&view=entrance` to a route link and press **Start driving**. Drag to orbit the entrance. Pinch or scroll to zoom. The camera follows the train from above between stations. Select **Follow** or **Cab** for driving.

### Street-level references

Google Maps was inspected manually for visible details. The game draws original 3D models and artwork offline. Forecourt depths, stall and vehicle positions, artwork and building dimensions are estimates fitted to the simulator. These views come from different years and can predate redevelopment.

| Station | Reference | Details used |
| --- | --- | --- |
| Madhubani | December 2019 contributor panorama and July 2023 Street View on the Madhubani–Sakri highway | Low mural frontage, yellow supports, roof sign, Maithili welcome gate, trees and auto stand |
| Samastipur Junction | June 2023 Street View on Station Road | Broad gate with red lettering, painted office frontage, stalls and a green steam locomotive on display |
| Patna Junction | November 2018 contributor panorama at the main entrance | Two-storey arcades, red roof signs, high lighting masts and parking |

### Map geometry

The map overlays tracks around 42 station sites, with platform features at 20 of them. Station pins use each site's latitude and longitude. The train marker follows its dispatched track. Both approaches to Samastipur use a shared track axis. Several other yards have a lateral adjustment based on the mapped platform edges.

The source geometry is in `www/js/data/real/biharRail.js`. The import script `scripts/real/bihar_detail.py` includes the Overpass queries and accepts the two local JSON exports. Outlying sidings in the 3D scene are scenery. They stop short of conflicting tracks, roads and water. Footbridges snap to the spacing of the overhead wires, and platform shelters fit the driveable railway. The buildings at Khudiram Bose Pusa, Muzaffarpur and the south side of Patna use mapped wall outlines. Those that conflict with the simulated platforms move outward. Heights, paint and windows are estimates.

Run `node scripts/test-bihar.mjs` to check station coordinates against the bundled station points and decode all building records. Run `npm test` for traffic, stations and simulation checks.
