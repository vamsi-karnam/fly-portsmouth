# Architecture

Fly Portsmouth is a static browser game: Three.js on WebGL 2, TypeScript, built with Vite. There is no server
and no account. The browser reads live weather (Open-Meteo) and the sea level (Environment Agency) directly.

## Systems

`src/main.ts` creates one `GameContext` and calls each system in a fixed order every frame:
environment, life, bird, world, landmarks, audio, screens. Systems talk through the context
(`src/core/contracts.ts`) and the typed event bus (`src/core/events.ts`), never through each other's classes.

| Folder | Content |
|---|---|
| `src/core` | Contracts, events, city data reader, quality levels, options, palette |
| `src/env` | Portsmouth clock, sun, moon, tide model, live weather, averaged weather |
| `src/world` | Terrain, ground, buildings, trees, street furniture, water, sky, light, weather effects, collision queries |
| `src/landmarks` | Hand-made landmark models |
| `src/bird` | Gull model and animation, flight, camera, keyboard and touch input, swoop, crosshair |
| `src/life` | Traffic, signals, people, food, fish, boats, reactions |
| `src/audio` | Sound mix, effects, voices |
| `src/ui` | Title, HUD, map, clock, menu, sources, postcards, challenges, posters of Pompey Billy, the lost passport, photo mode |
| `tools/citydata` | Python build of the city files from open data |
| `tools/qa` | Screenshot and test tools |
| `city` | Built city data (ODbL). See `docs/data-format.md` |

## Frame and units

Metres. `x` east, `y` up above Ordnance Datum, `z` south. Yaw 0 looks north, positive turns to the east.
The sea surface is at `env.tide`. The Spinnaker Tower stands at x -69.35, z 64.43, and the gull starts on its top platform at y 170.5 (`SPAWN`).

## Budgets

| Item | Limit |
|---|---|
| First visit, all files | 5 MB, about 40 requests |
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
