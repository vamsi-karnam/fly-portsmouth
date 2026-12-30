# City data format

The game loads the city from `/city`. All files are made by `tools/citydata/build_city.py` from open data.

## Frame and units

- `x` = British National Grid easting - 463000 (metres, east)
- `z` = -(northing - 100000) (metres, south)
- `y` = metres above Ordnance Datum Newlyn
- Lengths in the files are integers in decimetres unless a line below says otherwise.

## Container (`.fpb`)

`gzip( "FPB1" | uint32 headerLength | JSON header | zero padding to 4 bytes | sections )`

The header is `{ "kind", "meta", "sections": { name: [type, byteOffset, length] } }`. Offsets count from the
first byte after the padding. Types: `i8 u8 i16 u16 i32 u32 f32`, little-endian. Sections start on 4-byte limits.

**Lines** (roads, rings, coast) use five columns: `n` points per line, first point `x0`, `z0` (int32), then
`dx`, `dz` (int16) for the other points. Prefix `c` marks the coast lines in `ground`.

**Grids** use int16 deltas along each row. The first column holds the delta to the row above.

## Files

| File | Content |
|---|---|
| `manifest.json` | Version, build date, list of regions, attribution |
| `terrain.fpb` | `h` fine grid, `far` coarse grid. `meta.fine` and `meta.far` = `[x0, z0, step, nx, nz]` |
| `roads.fpb` | Edges between junction nodes: `cls width lanesF lanesB speed flags layer name a b flow`, nodes `nodeX nodeZ`, traffic controls `cEdge cAt cType cDir cGroup` |
| `ground.fpb` | Ground polygons in paint order: `type`, `ring` (1 = hole). Coast lines and `ckind`. Boundary `bx bz` |
| `places.fpb` | Points: `type x z yaw name`. `meta.names` is the text table for places and roads; entry 0 is empty |
| `region_i_j.fpb` | Buildings and trees of the 2 km square with corner `x = 2000 i`, `z = 2000 j` |

Region columns: rings (`n x0 z0 dx dz`), `base`, `eaves`, `rise` (decimetres), `roof`, `ridge` (pi / 256 radians),
`type`, `wall`, `roofColour`, `flags`, trees `tx tz` (int32) `th` (0.2 m) `tk` (0 broadleaf, 1 conifer, 2 palm, 3 small).

The number codes are in `src/core/city.ts` and must be the same in `tools/citydata/codes.py`.
