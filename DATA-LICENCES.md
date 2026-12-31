# Data, credits and licences

Fly Portsmouth is built on open data. Thank you to everybody who collects it, above all the OpenStreetMap mappers of
Portsmouth.

## Data in the game files

| Source | Used for | Licence |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors | Outlines of buildings, roads, crossings, signals, bus stops, parks, coast, places, city boundary | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| [Environment Agency LiDAR Composite 2022 and National LiDAR Programme 2020](https://environment.data.gov.uk/survey), © Environment Agency copyright and/or database right 2022. All rights reserved. | Heights of the ground, roofs and trees, brightness of roofs, outlines of houses that are missing in the map | [OGL v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) |
| [Department for Transport, road traffic statistics 2025](https://roadtraffic.dft.gov.uk/) | Number and types of vehicles | [OGL v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) |
| Published timetables, read on 30 December 2026: [Gosport Ferry](https://gosportferry.co.uk/ferry-service/timetables/), [Wightlink](https://www.wightlink.co.uk/plan-your-journey/timetables), [Hayling Ferry](https://www.haylingferry.net/), the hovercraft to Ryde ([National Express](https://timetables.nationalexpress.com/)) and the ferries to France, Spain and the Channel Islands ([Direct Ferries](https://www.directferries.com/)) | Times of the boats | Facts only |
| Published train timetable: [table 18, "Fareham and Havant to Portsmouth"](https://www.southwesternrailway.com/-/media/files/plan-my-journey/timetables/december-2026/ptt18-december-2026.pdf), 13 December 2026 to 15 May 2027, of South Western Railway, with its page on [Christmas travel](https://www.southwesternrailway.com/plan-my-journey/christmas-travel) and its carriage working notices for September to December 2026 | Times of the trains, their lengths and platforms. No text, layout, logo or picture was copied | Facts only |
| Bus timetables: [bustimes.org](https://bustimes.org) and the operator's public notice for route 3, read in December 2026 | Route numbers, end points and intervals of six routes. No text, map or picture was copied | bustimes.org ([its sources](https://bustimes.org/data)): contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Route 3: facts only |

The files in `city/` are a database derived from OpenStreetMap and are under the ODbL 1.0, see [city/LICENSE.md](city/LICENSE.md).

Some files in `src/` also hold data from OpenStreetMap, © OpenStreetMap contributors. That data is under the ODbL 1.0
too. The code around it is under the GPL-3.0.

| File | Data from OpenStreetMap |
|---|---|
| `src/landmarks/footprints.json` | Outlines and identifiers of the buildings that a landmark model replaces |
| `src/rail/tables/track.ts` | Lines of the railway |
| `src/life/sim/boats.ts` | Lines of the ferries |
| `src/life/sim/parking.ts` | Bus bays at The Hard Interchange |
| `src/landmarks/police-place.ts` | Place of the police station |
| `src/landmarks/models/stations.ts` | Place and length of the platforms |
| `fratton.ts`, `gunwharf.ts`, `north.ts`, `shore.ts` and `solent.ts` in `src/landmarks/models/` | Outlines of landmarks. A comment at each one names its source |

The same applies to any other landmark model that follows an outline of the map.

Photographs and web pages were used only to learn how the places look and to check facts. The models of the landmarks, trains
and stations are made in code.

The statue of Charles Dickens in Guildhall Square is by [Martin Jennings](https://martinjennings.com/projects/charlesdickens)
(2014). The statue of Nelson in Grand Parade is by F. Brook Hitch. The game shows simple models of both.

## Live data that the browser asks for

| Source | Used for | Licence |
|---|---|---|
| [Weather data by Open-Meteo.com](https://open-meteo.com/) | Weather now and in the next hours | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Environment Agency real-time data API](https://environment.data.gov.uk/flood-monitoring/doc/reference) | Tide gauge at Portsmouth | [OGL v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) |

This uses Environment Agency flood and river level data from the real-time data API (Beta).

**If you reuse the code:** the free service of Open-Meteo is for [non-commercial use](https://open-meteo.com/en/terms) only,
without adverts or subscriptions. The GPL lets you run a commercial copy of the game, but it does not cover this service. Get a
plan from Open-Meteo for that, or use another source in `src/env/live.ts`.

The averaged weather, used when no live value is available, is calculated from ERA5 hourly data, 2016 to 2025 (Copernicus
Climate Change Service / ECMWF, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), through the Open-Meteo archive.
Contains modified Copernicus Climate Change Service information. Neither the European Commission nor ECMWF is responsible
for any use of it.

## Software and voices

| Item | Used for | Licence |
|---|---|---|
| [Three.js](https://threejs.org/) | 3D drawing | MIT |
| [Fraunces](https://github.com/undercasetype/Fraunces), Copyright 2020 The Fraunces Project Authors | Headings | [SIL Open Font License 1.1](public/fonts/OFL-Fraunces.txt) |
| [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans), Copyright 2020 The Plus Jakarta Sans Project Authors | All other text | [SIL Open Font License 1.1](public/fonts/OFL-PlusJakartaSans.txt) |
| [Qwen3-TTS VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign) | The spoken lines. All voices are synthetic and made from a written description. They do not copy a real person. | Model: Apache 2.0. The finished voice files are part of this project: GPL-3.0. |

The two fonts are the Latin parts of the original files as packaged by [Fontsource](https://fontsource.org/), unchanged. The game
serves them itself, so no font service sees your visit.

Models of the gull, the landmarks, the vehicles and the people, the textures and most sounds are made by the code of this
game. So are the Christmas decorations, the fireworks and their sounds. Public web pages and photographs showed what stands
where, for example on [HMS Warrior](https://shapingportsmouth.co.uk/hms-warriors-tree-mendous-lights-make-a-festive-return/), and the date and time of the fireworks come from
announcements of Portsmouth City Council. No text, picture, name of a shop or logo was copied. A photograph
of the former police station in Highland Road on Wikimedia Commons (Hassocks5489, October 2017, CC0) showed the shape of its porch. Recordings that the game uses are listed in [public/audio/CREDITS.md](public/audio/CREDITS.md). The production build writes the
full licence texts of the packages to `third-party-licences.md`.

## Not official

This is a fun, non-commercial project. It is not made, approved or supported by any organisation, venue or authority that it
shows or names. Landmarks appear because they are part of the city. If something is wrong, please open an
[issue](https://github.com/vamsi-karnam/fly-portsmouth/issues).
