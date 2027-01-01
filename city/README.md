# Portsmouth and Hayling Island: map data for the game

This folder holds the whole city that the game loads: terrain, roads, ground areas, places, buildings and trees of
Portsmouth, with a simple background for Gosport, Portchester, Hayling Island and the Isle of Wight.

The folder [hayling](hayling) holds the same kinds of files for Hayling Island, its two harbours and the waterfront of
Langstone. The game loads them when the gull flies there. Squares of 500 m in both areas have one owner, see
[areas.ts](../src/core/areas.ts), so the files of the city did not change when the island came.

The data is a derivative database of OpenStreetMap. It has its own licence, see [LICENSE.md](LICENSE.md). The licence of
the game code does not cover this folder.

## Where the data comes from

| Source | Used for | Date | Licence |
|---|---|---|---|
| OpenStreetMap, through the Overpass API | Roads, building outlines, ground areas, coast, places, mapped trees | 30 December 2026, 09:31:34 UTC; Hayling Island 1 January 2027, 09:01 to 09:04 UTC | ODbL 1.0 |
| Environment Agency LiDAR Composite, 1 m (terrain and last-return surface model) | Terrain, building heights, roof shapes, missing buildings | 2022 edition | OGL v3.0 |
| Environment Agency National LiDAR Programme, 1 m (vegetation model, intensity) | Tree tops, roof darkness | 2020 edition | OGL v3.0 |
| Department for Transport, road traffic statistics | Traffic on main roads, 57 count points in the city and 17 around Hayling Island | 2025 | OGL v3.0 |

Attribution text to show with the data:

> Map data © OpenStreetMap contributors (openstreetmap.org/copyright). © Environment Agency copyright and/or database right 2022. All rights reserved.
> Contains Department for Transport data. Contains public sector information licensed under the Open Government
> Licence v3.0.

## What is measured and what is a guess

Measured or mapped:

- Ground heights on land and between the tides, building heights, roof shapes and ridge directions.
- Streets, one-way directions, crossings, traffic signals, speed limits where they are tagged.
- Outlines of the buildings that OpenStreetMap has.

Estimated:

- **Outlines of many terraced houses.** OpenStreetMap has no outline for a large part of the terraces in Fratton, Milton,
  Stamshaw, Copnor and Southsea. The build finds these rows in the LiDAR surface. The row and its height are real; the
  number of houses and the exact party walls come from the usual house width. These entries have the flag `estimated`.
- **Rear wings** of terraced houses: their side, width and reach follow the surface, in a simple shape.
- **Building types and colours.** They follow rules: tags, size, height, neighbours, land use, shops nearby and the
  district. Nobody checked single houses.
- **Shop fronts** between mapped shops on shopping streets, and **bay windows** in the Victorian districts.
- **The sea bed.** The laser stops at the water surface. The channels, docks and the Solent are a simple model.
- **Low land.** Streets below +3.2 m behind sea walls are lifted to at least +2.7 m, so that the highest tide of the
  game does not flood them. Where a street runs along the shore, the slope to the sea starts a few metres further out.
- **Traffic on small roads**, and everything outside the city boundary: simple boxes from LiDAR, heights of the Isle of
  Wight from a few known hills.
- Trees taller than 3 m come from the vegetation model. Their kind is a guess from the shape of the crown.

Known gaps: buildings that are newer than the survey have a usual height for their type, not a measured one. Complex
roofs (hospital, university, shopping centres) are reduced to a few flat parts. Lock gates are not modelled.

Businesses have no names in the data, so that the game shows no real brands.

## Files

`manifest.json` lists the files, the number of buildings by source and the attribution. The binary format is described in
[docs/data-format.md](../docs/data-format.md). The total download is 1.1 MB, and 0.4 MB more for Hayling Island. All areas together may not be
larger than 1.8 MB: the build stops above that.

## How to build it again

You need Python 3.11 or newer and about 5 GB of disk space. On Linux and macOS, write `.venv/bin/python` instead of
`.venv/Scripts/python`.

```
python -m venv .venv
.venv/Scripts/python -m pip install -r tools/citydata/requirements.txt
.venv/Scripts/python tools/citydata/download_osm.py
.venv/Scripts/python tools/citydata/download_survey.py lidar
.venv/Scripts/python tools/citydata/download_survey.py intensity
.venv/Scripts/python tools/citydata/download_counts.py
.venv/Scripts/python tools/citydata/build_city.py
npx vitest run tests/city.test.ts
```

The downloads take about 1.3 GB in `data/raw`, and the survey grids another 3.6 GB in `data/cache`. A build takes
between 6 and 25 minutes, depending on what else the computer does. The search for missing houses is cached. The
build works in `data/cache/city-build` and swaps the finished files into this folder. If another program holds a file open, the build says so: run `tools/citydata/publish.py` again.

The numbers of the buildings change with each build, and the game keeps three short lists of them in `src/core/misread.ts`:
survey outlines that stand on a railway track or on a street, and crowns of trees that the survey took for houses. Afterwards run `npx vitest run tests/misread.test.ts tests/rail.test.ts`.
Where the first two lists do not fit any more, the tests show the numbers that are missing or not needed. The third list was made by looking at
the survey heights of each outline; the comment beside it has the rule.

### Hayling Island

The same scripts build the island when `FP_AREA` names it. They read the finished terrain of Portsmouth, so build the city first.
In PowerShell, write `$env:FP_AREA = 'hayling'` once instead of the word in front of each line.

```
FP_AREA=hayling .venv/Scripts/python tools/citydata/download_osm.py
FP_AREA=hayling .venv/Scripts/python tools/citydata/download_survey.py hayling
FP_AREA=hayling .venv/Scripts/python tools/citydata/download_counts.py
FP_AREA=hayling .venv/Scripts/python tools/citydata/build_city.py
npx vitest run tests/areas.test.ts tests/towns.test.ts tests/shore.test.ts
```

What is different there: the country has fields, holiday parks and boat parks of its own, land without any use on the map is grass
and not paving, and the survey of 2020 has no trees and no roof brightness east of Black Point. All of this is in
`tools/citydata/areas.py` and in the rules for `rural` areas.

To look at the result, draw maps to `test-output/citydata`:

```
.venv/Scripts/python tools/citydata/maps.py type,roof,network 0,700,2600,2100 0.75
```
