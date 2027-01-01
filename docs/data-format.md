# City data format

The game loads the city from `/city`, and Hayling Island from `/city/hayling` when the gull flies there. Both have the same kinds of
files in the same frame. All files are made by `tools/citydata/build_city.py` from open data. The build
writes to `data/cache/city-build`; `publish.py` then packs the finished files for the game, swaps them into `/city` and
compares their hashes.

Code reads these files only through `src/core/city.ts`. The columns below can change; the decoded types there stay.

## Frame and units

- `x` = British National Grid easting - 463000 (metres, east)
- `z` = -(northing - 100000) (metres, south)
- `y` = metres above Ordnance Datum Newlyn
- Angles are headings: 0 = north, clockwise.
- Lengths in the files are integers in decimetres unless a line below says otherwise.

## Container (`.fpb`)

A plain file is `"FPB1" | uint32 headerLength | JSON header | zero padding to 4 bytes | sections`. The build stores it with
gzip. The files in `/city` are packed again: `"FPB2"` and then one stream of the coder in `src/core/squeeze`.

The header is `{ "kind", "meta", "sections": { name: [type, byteOffset, length] } }`. Offsets count from the
first byte after the padding. Types: `i8 u8 i16 u16 i32 u32 f32`, little-endian. Sections start on 4-byte limits.

### How numbers are packed

Columns where most bytes are equal pack best, so larger integers are stored in three ways.

- **Byte columns.** `name` is stored as `namel` (low byte), `nameh` (high byte) and, for 3-byte numbers, `namet` (top
  byte), in two's complement.
- **Steps.** Columns marked "steps" hold the difference from the entry before. The first entry is the value itself.
- **Lines.** `n` points per line; first points `x`, `z` (3-byte steps from the first point of the line before);
  then `dx`, `dz` (byte columns) for the other points of all lines.
- **Rings of buildings** are lines with one more trick: from the third step on, a step is stored as its sum with the
  step two places before it. Opposite walls are parallel, so the sum is 0 for a rectangle. Rings are open: the last
  point does not repeat the first.
- **Grids.** Row by row. `guess = (left + up) >> 1` (a missing `up` counts as 0; the `left` of the first column is the
  value above it; the very first is 0). The value is `guess + stored * step`, with `step` = 3 for `guess >= 20`, 5 for
  `guess > -35`, else 9. Land is exact to 0.1 m, the ground between the tides to 0.2 m, the sea bed to 0.4 m.

### How the files are packed for the game

gzip looks for repeated bytes, but the city is numbers. The coder in `src/core/squeeze` knows what each column means:

- `columns.ts` says which earlier numbers are a hint for the next one. A wall runs along the wall two places before it, so the
  second coordinate follows from the first. A height follows from the slopes around it. The height of a roof follows from its shape.
- `coder.ts` turns each number into a few yes-or-no questions. Every hint gives a guess from what came in similar places
  before, a small mixer weighs the guesses, and an arithmetic coder stores only how wrong the mix was.
- `file.ts` writes the plain file again, byte for byte. The rest of the game does not know that the file was packed.
- `tools/citydata/squeeze.ts` packs. It runs the same functions, unpacks each result and compares it with the source.
- `tools/citydata/apply_footprints.ts` frees the plots of new landmark models in the packed files, without a new build.

All files of Portsmouth together: 1.63 MB with gzip, 1.07 MB with the coder. Hayling Island: 0.63 MB and 0.40 MB. The build refuses
more than 1.8 MB for all areas. Terrain needs about 0.2 s on a laptop, a full region less than
0.1 s, in workers (`src/core/unpack.ts`). The arithmetic is the same in every browser because it uses only integers, `+ - * /`
and tables made from them. Do not use `Math.exp`, `Math.log`, `Math.pow` or `Math.hypot` there: their last digits differ.

A new column needs an entry in the lists of `file.ts` and a line in `columns.ts`. A change of the coder needs all files packed
again: `publish.py` does it.

## Files

| File | Content |
|---|---|
| `manifest.json` | Version, build date, `counts` (buildings by source), list of regions, attribution |
| `terrain.fpb` | Grids `h` (fine) and `far` (coarse). `meta.fine` and `meta.far` = `[x0, z0, step, nx, nz]` |
| `roads.fpb` | Edges between junction nodes, nodes, traffic controls |
| `ground.fpb` | Ground polygons in paint order, coast lines, council boundary |
| `places.fpb` | Points. `meta.names` is the text table for places and roads; entry 0 is empty |
| `region_i_j.fpb` | Buildings and trees of the 2 km square with corner `x = 2000 i`, `z = 2000 j` |

The number codes are in `src/core/city.ts` and must be the same in `tools/citydata/codes.py`.

### Terrain

- The sea bed is a model, because the laser does not go through water: gentle at beaches, deeper than -5 m at quays
  and in docks. All docks and locks are filled with sea and open to it. Lock gates are not modelled.
- Land behind the coast line that is lower than 3.2 m is lifted gently to at least 2.7 m, so that the highest tide of
  the game (+2.6 m) does not flood streets that are dry in reality behind their sea walls.
- Where a street runs along the shore, the grid points just in front of it have the height of the street. Without this,
  the sea would cut notches into the street, because the grid step is 10 m.
- Lakes are flat and lie 0.5 m below their banks. The ground code `lake` is painted at terrain height.
- The far grid is survey data as far as the survey goes. Hayling Island, the land beyond Fareham and the Isle of Wight
  are smooth surfaces through known heights.

### Roads

| Column | Meaning |
|---|---|
| `n` | Number of points between the two end nodes. The ends are the nodes themselves |
| `dx`, `dz` | Steps from point to point, from node `a`, without the last step to node `b` |
| `a` (steps), `b` (3 bytes, minus `a`) | Node indexes |
| `cls`, `width`, `lanesF`, `lanesB`, `speed`, `layer` | Class, carriageway width, lanes along and against, mph, level |
| `flags`, `flow`, `name` | Byte columns. `flow` = vehicles in a day / 100, in the direction or directions of the edge |
| `nodeX`, `nodeZ` (3-byte steps) | Nodes, sorted along a space-filling curve |
| `cEdge` (steps), `cAt`, `cType`, `cDir`, `cGroup` | Controls: edge, distance from `a`, type, direction, junction |

- Separate sidewalk ways are merged into the pavement flags of their road. Crossings are controls, not edges.
- Motor traffic uses classes 0 to 7 without the flag `noMotor`. This network is one connected piece.
- `cDir` is 1 for traffic that moves from `a` to `b`, -1 for the other way, 0 for both (crossings).

### Ground

Lines `n x z dx dz` with `type` and `ring` (1 = hole of the outer ring before it). Later polygons lie on top of
earlier ones. The coast has the prefix `c` and `ckind`; the land is on its left. Boundary: `bx`, `bz` (int32).

- Coast kind 1 (wall or quay) is used only where deep water lies in front of the wall. A sea wall behind a beach or
  behind mud has kind 0.
- `pier` (20) and `pontoon` (21) lie above the water: a deck on piles, and a deck that floats.

### Places

`type`, `x`, `z` (3-byte steps), `yaw` (256 steps for a full circle), `name` (byte columns). Street furniture faces the
nearest street, benches on the sea front and beach huts face the sea. Businesses have no name, on purpose.

### Regions

Single buildings:

| Column | Meaning |
|---|---|
| `n x z dx dz` | Rings, counter-clockwise from above. The first wall is the front: it faces the street |
| `base` (steps), `eaves`, `rise` | Lowest ground at the walls, height of the walls, height of the roof above them |
| `roof`, `type`, `wall`, `roofColour`, `flags` | Codes |
| `ridge` | Ridge direction, counted from the direction of the first wall, in pi / 256 |

Rows of joined houses are one record each. The decoder writes every house, and its rear wing directly after it.

| Column | Meaning |
|---|---|
| `rX`, `rZ` (3-byte steps), `rU`, `rV` | Start of the front line, and the vector to its end. The houses are on its left |
| `rD`, `rN` | Depth of the main body, number of houses |
| `rB` (steps), `rS` | Ground at the start, and its rise to the end |
| `rE`, `rR`, `rF`, `rT`, `rL` | Eaves, rise, roof, type, flags |
| `rG`, `rH` | Reach of the rear wings behind the main body, and their height |
| `hw`, `hc`, `hs` | For each house: wall colour, roof colour, and bits: 0-1 wing (0 none, 1 start side, 2 end side, 3 full width), 2 shop front |

A lean roof is high on the side of the vector `(cos ridge, sin ridge)`, or on the other side with the flag `leanFlip`.

Trees: `tx`, `tz` (3-byte steps, 0.5 m), `th` (0.2 m), `tk` (0 broadleaf, 1 conifer, 2 palm, 3 small).
