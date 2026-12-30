# Photo textures
All third-party scans are CC0 (public domain) from Poly Haven, repackaged for the game.
- brick: "Large Red Bricks", Rob Tuytel, https://polyhaven.com/a/large_red_bricks (toned down)
- masonry (tunnel linings and portals): "Medieval Blocks 03", Rob Tuytel, https://polyhaven.com/a/medieval_blocks_03
- grain, paver: made from "White Plaster 02", Rob Tuytel, https://polyhaven.com/a/white_plaster_02
  and "Smooth Concrete Floor", Dimitrios Savva, https://polyhaven.com/a/smooth_concrete_floor
- cover (grass, weeds, ferns, big-leaved plants, bushes, flowers, crops; the 3D scans photographed from the side, laid by scripts/ground/plants): "Fern 02",
  "Anthurium Botany 01", "Calathea Orbifolia 01" by Rob Tuytel and Rico Cilliers; "Shrub Sorrel 01", "Tree Small 02" by Rico Cilliers; "Grass Medium 01", "Weed Plant 02",
  "Nettle Plant", "Dandelion 01", "Celandine 01" by Rob Tuytel and Rico Cilliers; "Grass Medium 02",
  "Grass Bermuda 01", "Shrub 03" by Rico Cilliers; "Flower Heliophila" by Jenelle van Heerden; "Periwinkle Plant"
  by Amal Kumar. Ears of wheat, mustard petals, cane stems and kans plumes were modelled for the game.
- leaves (sprays cut out of scanned trees, and bark; made by scripts/ground/plants): "Island Tree 01", "Island Tree 02", "Jacaranda Tree",
  "Pachira Aquatica 01", "Fir Sapling", "Pine Sapling Small", Rob Tuytel and Rico Cilliers; "Tree Small 02", Rico Cilliers; bark from "Tree Bark 03",
  Rob Tuytel, and "Palm Tree Bark", Dimitrios Savva and Rico Cilliers. Fern and coconut fronds, fan leaf and banana leaf were modelled for the game.
- grass, grass-d (turf seen from above, laid from "Grass Medium 01/02" and "Grass Bermuda 01") and floor (floor of a forest, from "Forest Leaves 02",
  Rob Tuytel): made by scripts/ground/plants
- ground (made by scripts/ground/build.py; authors on each page): turf "Forest Ground 01" (forrest_ground_01), earth "Dry Mud Field 001", laterite "Red Laterite Soil
  Stones", sand "Sandy Gravel 02", stony "Rocky Trail", aerial "Aerial Ground Rock", litter "Forest Leaves 03". rock: "Rock 08", Rob Tuytel
- ballast, ballast-n, ballast-x: procedural fractured granite, baked with scripts/ground/ballast.py
- height, roughness and shading of the same surfaces: brick-x and masonry-x from the maps of "Large Red Bricks" and "Medieval
  Blocks 03"; earth-d, laterite-d, sand-d, stony-d and turf-d from the maps of the same ground scans; paver-x worked out from the game's own maps
Each asset is at https://polyhaven.com/a/<name in lower case with underscores>. The ground scans and rock are divided by their
own average colour (mid-grey = unchanged), so the game's regional ground colours stay in charge.

- Roads (street, highway, tar-n, tar-r): composites of Rob Tuytel’s
  [Asphalt 02](https://polyhaven.com/a/asphalt_02), CC0. 1K diffuse, OpenGL
  normal and roughness scans with generated wear, dust and road markings.
  Verge and verge-n use the Sandy Gravel 02 and Rocky Trail scans above.
  Rebuild with scripts/ground/roads.py.
- Paving of stations and yards (tar, block, kota, chequer, granite): tar is the middle of the street scan above
  (Asphalt 02, CC0) joined at its edges; the split face of the Kota stone is from
  [Granite Tile](https://polyhaven.com/a/granite_tile), Charlotte Baglioni, CC0; the interlocking blocks, chequered tiles
  and granite are worked out by scripts/ground/paving.py, no picture used.
- Walls, bridges and roofs (made by scripts/ground/civil.py, all CC0 from Poly Haven): conc, conc-n, plank, plank-n from
  [Concrete Wall 008](https://polyhaven.com/a/concrete_wall_008), Dario Barresi and Charlotte Baglioni; plaster, plaster-n from
  [Painted Plaster Wall](https://polyhaven.com/a/painted_plaster_wall), Amal Kumar, and
  [Rough Plasterbrick 05](https://polyhaven.com/a/rough_plasterbrick_05), Rob Tuytel; tin, tin-n from
  [Corrugated Iron 03](https://polyhaven.com/a/corrugated_iron_03), Charlotte Baglioni; steel, steel-n from
  [Green Metal Rust](https://polyhaven.com/a/green_metal_rust), Rob Tuytel; the rust on tin and steel from
  [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02), Rob Tuytel. Rivets, joints and the chequered plate are worked out.
