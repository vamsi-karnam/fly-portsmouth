/** Colours shared by the city data build, the buildings and the landmarks. Indexes are stored in the region files. */
export const WALL_COLOURS = [
  0x9c5a45, // 0 red brick, the usual Portsmouth terrace
  0xb27a5c, // 1 orange-red brick
  0xc9a877, // 2 yellow or buff brick
  0x7d4a3c, // 3 dark red brick
  0xe9e3d5, // 4 cream render
  0xf3f1ea, // 5 white render or stucco
  0xd9cbb4, // 6 pale stone
  0xb9b6ae, // 7 grey concrete
  0x8f979c, // 8 grey metal cladding
  0x9fb4c4, // 9 blue-grey glass
  0xcfd6d8, // 10 light panel
  0x6d6f70, // 11 flint or dark stone
  0xc8d9d3, // 12 pale green render
  0xe8d3c3, // 13 pale pink render
  0x5f7a8c, // 14 navy-blue panel
  0xa38c6d, // 15 brown weatherboard
] as const;

export const ROOF_COLOURS = [
  0x4d5157, // 0 dark slate
  0x64666a, // 1 weathered slate
  0x8a5344, // 2 red clay tile
  0x73564a, // 3 brown concrete tile
  0x9a6b52, // 4 light red tile
  0x8d8f8e, // 5 grey felt or membrane
  0xb4b6b3, // 6 light membrane
  0x6f7d80, // 7 metal sheet
  0x7fa394, // 8 green copper
  0xa7a08f, // 9 gravel
] as const;
