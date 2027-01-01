# Architecture

Fly Portsmouth is a static browser game: Three.js on WebGL 2, TypeScript, built with Vite. There is no server
and no account. The browser reads live weather (Open-Meteo) and the sea level (Environment Agency) directly.

## Systems

`src/main.ts` creates one `GameContext` and calls each system in a fixed order every frame:
environment, life, bird, world, landmarks, decor and events, audio, screens. Systems talk through the context
(`src/core/contracts.ts`) and the typed event bus (`src/core/events.ts`), never through each other's classes.

| Folder | Content |
|---|---|
| `src/core` | Contracts, events, city data reader, quality levels, options, palette |
| `src/env` | Portsmouth clock, sun, moon, tide model, live weather, averaged weather |
| `src/world` | Terrain, ground, buildings, trees, street furniture, water, sky, light, weather effects, collision queries |
| `src/landmarks` | Hand-made landmark models |
| `src/festive` | Christmas decorations, the Bonfire Night display and the New Year fireworks, and on Hayling Island (`island.ts`) the dinghy races, the Remembrance parade and the Christmas lights. A small calendar decides, and the rest loads only in season, near the gull, or when the player watches an event |
| `src/bird` | Gull model and animation, flight, camera, keyboard and touch input, swoop, crosshair |
| `src/rail` | Tracks, trains by the timetable, level crossing, and the small seafront railway on Hayling Island. It loads after the city |
| `src/life` | Traffic, bus routes, signals, people who keep clear of the walls, food, fish, boats, reactions. `town.ts` is one set of streets with everybody on them: the city and the island each have one |
| `src/life/shore` | Seals, porpoises, dolphins, waders and windsurfers of Hayling Island. It loads with the island |
| `src/audio` | Sound mix, effects, voices |
| `src/ui` | Title, HUD, map (`map-layers.ts` has the groups of the list and of the pins), clock, menu, events to watch again, sources, postcards, challenges, trails and deeds on Hayling Island (`outing-rules.ts` has the rules, `outings.ts` the screens), posters of Pompey Billy, a small surprise, photo mode |
| `tools/citydata` | Python build of the city files from open data |
| `tools/rail` | Python build of the train tables from the printed timetable |
| `tools/qa` | Screenshot and test tools |
| `city` | Built city data (ODbL), with Hayling Island in `city/hayling`. See `docs/data-format.md` |

## Frame and units

Metres. `x` east, `y` up above Ordnance Datum, `z` south. Yaw 0 looks north, positive turns to the east.
The sea surface is at `env.tide`. The Spinnaker Tower stands at x -69.35, z 64.43, and the gull starts on its top platform at y 170.5 (`SPAWN`).

## Two areas, one world

Hayling Island is an add-on with data files of its own. `src/core/areas.ts` decides who owns what, and everything else asks it:

- `inHayling(x, z)` is for squares: ground, buildings, trees, sea bed, lamps, moored boats.
- `livesInHayling(x, z)` is for everybody who moves. The line is the middle of the harbour mouth, so Eastney stays with the city.
- The island loads when the gull comes nearer than 3.4 km (2.2 km at low quality), or when the player chooses a place there on the
  map. Before that the files of Portsmouth show its edge. Then the city hands the squares over in one frame.
- Both areas share the sea, the clock, the tide and the sky. The weather blends between four places (`src/env/field.ts`).
- A car on a road of both areas passes from one town to the other at the line, with its speed and its place.

## How the speed is kept

- **Pace** (`src/core/pace.ts`) watches the time between pictures. It first takes away pixels, then every second drawing of the
  moving shadows when the processor is the limit, then a quality level, and it gives all of them back when there is time.
- `src/core/quality.ts` chooses the level for the start from what the browser tells. Safari hides the memory and most processor
  cores, so a sharp screen stands for a newer iPhone (medium). Computers with 8 threads start at high, phones with 8 GB at medium. A phone
  that says 4 GB starts at low and goes one level up, once, after a long smooth flight.
- **Workers** unpack the city files (`src/core/unpack.ts`), build all meshes and ground pictures (`src/world/worker`), sort the
  street network (`src/life/topology.worker.ts`) and paint the map (`src/ui/map-worker.ts`).
- **One heavy step for each picture.** `src/world/stream.ts` hands the results to the graphics card in small parts, and
  large ground pictures in pieces of one megabyte.
- **No first time during the flight.** A driver needs up to a quarter of a second for the first drawing with a new shader.
  `src/world/render/warm.ts` compiles all of them and draws each one once while the title screen is up. A part that arrives later
  calls `World.prepareToDraw()` before it joins the scene.
- **Memory.** Arrays leave the main memory as soon as the graphics card has them. A function that lives as long as a mesh keeps
  everything alive that stands around it, so such functions are made outside of the methods that hold the arrays.
- **Trees** are chosen in squares of 125 m, the nearest first. Close ones are models, the others are pictures of the same models.
- **The map** copies its last picture when it moves, and paints only the new strips (`src/ui/map-sheet.ts`).

## Budgets

| Item | Limit |
|---|---|
| First visit, all files | 4.5 MB as files, about 3 MB over the network |
| Code (gzip) | 350 KB with Three.js, landmarks loaded later |
| Draw calls | 250 on medium, 150 on low |
| Triangles in view | 1.2 million on high, 350,000 on low |
| Frame time | 60 fps on a laptop with integrated graphics, 30 fps or more on a mid-range phone |
| Main-thread stall | below 12 ms per frame while the city streams: use workers and small steps |

## Rules

- Geometry, animation and textures are made by code. Do not add model or image files without a strong reason.
- Materials keep `fog: true`, so all systems fade into the same sky. Use the shared colours in `src/core/palette.ts`.
- Reuse vectors, no allocation in the update loops. Dispose what leaves the scene.
- `ctx.quality` can change during play. Read the values each time.
- `dt` is 0 while the game is paused. Sky, water and camera may use real time, the city may not move.
- Everything random takes a seed (`src/core/rng.ts`), so tests repeat.
- No real company names, logos or liveries. Landmark names are fine.
- British English in all text. No emoji.
- Accessibility: respect `prefers-reduced-motion`, keep text at WCAG AA contrast, support the keyboard.

## Test options

Add these to the address: `at=x,y,z`, `yaw=degrees`, `view=first|third`, `time=2026-07-01T14:00`, `weather=rain`,
`tide=1.2`, `wind=x,z`, `quality=low|medium|high`, `seed=7`, `empty=1`, `autostart=1`, `debug=1`.
`window.__fp` gives the context and frame statistics.
