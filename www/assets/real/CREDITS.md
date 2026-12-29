# Real map data (this folder and js/data/real/lines.js)

- Track, tunnels, stations, roads, rivers, lakes, power lines: © OpenStreetMap contributors, Open Database License (ODbL),
  https://www.openstreetmap.org/copyright, taken from the Overture Maps Foundation release 2026-12-16.0 (https://overturemaps.org)
- Additional Bihar station tracks, yard lines, platforms, pedestrian bridges and station building outlines in
  `js/data/real/biharRail.js` are © OpenStreetMap contributors, ODbL, https://www.openstreetmap.org/copyright.
  Extracted via Overpass API (2026-12-28) and converted to local decimetres by `scripts/real/bihar_detail.py`.
- Places (schools, temples, hospitals, works): Overture Maps Foundation, https://docs.overturemaps.org/attribution (CDLA Permissive 2.0)
- Building outlines: Overture Maps Foundation, which joins OpenStreetMap (ODbL), Google Open Buildings and Microsoft footprints (ODbL)
- Heights: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by
  the European Union and ESA; all rights reserved
- Land cover: © ESA WorldCover project 2021 / contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover
  consortium, CC BY 4.0
- Colours of the ground: contains modified Copernicus Sentinel data 2023-2025 (Sentinel-2 L2A, from the Element 84 archive on AWS)
- Madhubani to Patna: positions of brick kilns, a few ponds, landmarks, and the side, footbridges and roofs of the stations were read by eye
  from Esri World Imagery (Esri, Vantor, Airbus DS) in the ArcGIS Map Viewer and drawn by hand, which Esri allows for vector data
  (https://www.arcgis.com/home/item.html?id=8e90a00a0a6845a49262e0b756f57a10). No part of the imagery is included.
- Stations of the classic lines and the All-India network (`towns/`, `js/data/real/towns.js`): the same sources, release and terms as above
- Colours of platform roofs and footbridges (`js/data/real/roofs.js`), and a check of every station's position: noted by eye from Esri World
  Imagery (Esri, Vantor, Airbus DS). No part of the imagery is included.

The data were cut to the surroundings of the line, simplified and repacked. The files, as databases derived from OpenStreetMap, are
available under the ODbL.
