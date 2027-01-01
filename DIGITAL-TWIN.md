# How real is this Portsmouth?

Fly Portsmouth is a game about a hungry gull, but the city below the gull is a copy of a real one. This page lists what the game takes from real life, where each part comes from, how it works, and where the copying stops and the guessing starts.

A copy of a real place that follows the real clock is often called a digital twin. This one is a modest example. It has two live connections, the weather and the sea level. It calculates the sun, the moon and the tide. It follows published boat, train and bus timetables and official traffic counts. The rest is mapped, measured from the air, or estimated by rules.

Since January 2027 the map goes on to the east: [Hayling Island](#hayling-island), its two harbours and the waterfront of Langstone follow the same rules. That part has a section of its own.

Please do not use it for navigation, to catch a ferry, or to plan anything that matters.

> **People and traffic are aggregated trends, not an emulation of real life.** The number of people, joggers, cars and buses follows what is known in general: official yearly traffic counts, published timetables, regular events such as match days or the Saturday morning run, and typical patterns for the hour, the season and the weather. Rules turn these into a believable street. The game does not observe the city while you play, apart from the weather and the sea level. Nobody in it stands for a real person, no car for a real car, and a crowd in the game does not show that a real place is busy at that moment.

## Everything at a glance

The third column uses six words:

- **Live**: your browser asks for it while you play.
- **Measured**: somebody measured or mapped the real thing.
- **Calculated**: it follows from known laws, such as the movement of the sun.
- **Published**: an operator or an authority printed it.
- **Modelled**: a rule or a formula makes a reasonable estimate.
- **Invented**: made up to look right.

| Thing | Source | Kind |
|---|---|---|
| Streets, parks, coast, crossings, bus stops | OpenStreetMap, 30 December 2026; Hayling Island 1 January 2027 | Measured |
| Building outlines | OpenStreetMap; laser survey where the map has none | Measured, and modelled |
| Heights of ground, roofs and trees | Environment Agency laser surveys | Measured |
| Building types, colours, windows, shop fronts | Rules based on the map and the survey | Modelled |
| Sea bed below low water | Simple depth model | Modelled |
| Clock, sun, moon, sunrise, sunset | Astronomical formulas for Portsmouth | Calculated |
| Weather, temperature, wind, visibility | Open-Meteo, for four places between Portsmouth and Chichester Harbour | Live |
| Weather when the live feed is missing | Ten-year monthly averages | Modelled from measurements |
| Sea level | Portsmouth tide gauge and a tide model fitted to it | Live, and calculated |
| Waves | Formula driven by the wind | Modelled |
| Number and mix of vehicles on main roads | Department for Transport counts, 2025 | Published |
| Buses: routes, end points, hours and intervals of eight routes | Timetables of December 2026 and January 2027 | Published, and modelled |
| Traffic by hour of the day | Typical UK city pattern | Modelled |
| Traffic signal positions | OpenStreetMap | Measured |
| Traffic signal timings | None | Invented |
| Number of people on foot | Rules based on places, hour and weather | Modelled |
| Gosport, Hayling and Isle of Wight boats, hovercraft | Timetables of the operators | Published |
| Large ferries to France, Spain and the Channel Islands | A typical January week | Published, simplified |
| Trains: which ones run, where they call and when | Timetable of the railway, 13 December 2026 to 15 May 2027 | Published |
| Trains: platforms, number of cars, seconds between the stations | Working notices where they fit, rules where they do not | Published, and modelled |
| Small seafront railway on Hayling Island: days and departures | Timetable of the railway | Published |
| Food hours of seven pubs on Hayling Island | Public pub listings, 1 January 2027 | Published |
| Naval ships, cargo ships, tugs, fishing boats, yachts | Typical habits of the harbour | Invented |
| Yachts in the marinas | Mapped pontoons, filled by rule | Modelled |
| Birds and fish | Typical places and seasons | Modelled |
| Seals | Public counts by month, 2009 to 2019, and the tide | Modelled from counts |
| Porpoises, dolphins and windsurfers | Real seasons and real weather limits; who comes and when is our own | Invented |
| Landmarks | Built by hand from maps, surveys and public facts | Measured, and modelled |
| Christmas lights, trees and market, 18 November to 5 January | Public reports and pictures of the real ones | Modelled |
| Bonfire Night fireworks on Southsea Common | Date, time and length announced by the council; the show itself is our own | Published, and invented |
| New Year fireworks over the whole city | Our own idea, from midnight GMT | Invented |
| Dinghy races in Chichester Harbour | Calendar of the sailing club and reports of the races; each boat sails by rule | Published, and modelled |
| Remembrance parade on Hayling Island | Day, start and way from the council's notices | Published, and modelled |
| Christmas lights on Hayling Island, first Saturday of December to 6 January | Public reports of the last two years | Modelled |
| Gull calls | Recordings of real herring gulls | Measured |
| All other sounds, and all voices | Made by code, and by a speech model | Invented |

## The city

**What is real.** The streets, parks, coast, bus stops and about 29,400 building outlines come from OpenStreetMap, the free map that volunteers make. The copy was taken on 30 December 2026. Heights come from LiDAR ("light detection and ranging"), which is a laser survey from an aircraft. The Environment Agency publishes it with one measurement for each metre. Ground and buildings use the 2022 edition; trees and roof brightness use the 2020 national survey.

**Scale.** One unit in the game is one metre. There is no squeezing or stretching, so a flight from the Spinnaker Tower to Eastney covers the real distance.

| Part | How it is made |
|---|---|
| Ground | One height every 10 metres in the city, every 100 metres outside it. The survey was flown near low water, so the beaches and mud flats are real too. |
| Mapped buildings | 29,442 outlines from OpenStreetMap. The survey gives each its height and the roof shape: flat, gabled, hipped, pyramid or lean-to. |
| Unmapped buildings | 45,576 outlines from the survey. The map has gaps in the terraces of Fratton, Milton, Stamshaw and Copnor. A program walks along each street, finds the wall behind the pavement and cuts the row into houses. The rows are real; the exact party walls are estimates, good to about a metre. The game leaves out 308 of them that turned out to be something else: 179 were the crowns of trees, 78 stood on a street and 51 on a railway track. |
| Trees | 26,000, of which about 3,500 are mapped. The rest are tree tops taller than 3 metres in the survey, with street and park trees first. Woods are filled in by the game. |
| Streets | 881 km, with mapped one-way directions, lanes and speed limits where they are tagged. |
| Road markings | Zebra crossings with their beacons, crossings with lights, and the stop lines at signals stand where they are mapped. Centre lines, give way lines, zigzag lines and yellow lines follow rules. They are guesses, so do not park by them. |
| Street furniture | Bus stops, benches, post boxes, bike bays, flagpoles and similar items stand where they are mapped. |
| Neighbours | Gosport and Portchester are plain boxes with heights from the survey, and so is the edge of Hayling Island until the real island has loaded: 9,614 in all. The Isle of Wight is a smooth shape through a few known hills. |

**What is estimated.** Nobody checked single houses. The type of a building, its colour, windows, doors and shop front follow rules: map tags first, then size, height, neighbours, nearby shops and district. Dark roofs are dark because the laser saw less light come back. Old Portsmouth, the Owen villas, the white sea front and the red Victorian terraces have their own colours.

**Gardens and yards** are estimates too. A fixed rule derives the plots, walls, fences, hedges, sheds, drives and the cars on them from the building outlines, the streets and the land use, so each house always has the same garden. The fences of works yards, playgrounds and small courts, and the containers, skips and pallets beside the works, are made in the same way. A house that stands alone in the middle of town or in a park gets no garden. None of them is surveyed, and they do not show real property boundaries. The gull flies through garden walls and fences.

**Mistakes of the survey.** From the air a raised motorway lane, the ramp of a bridge or a parked lorry looks like a roof. About 80 such shapes stood on a street, and they are taken out. A few streets really run through a building, for example below the student halls in Isambard Brunel Road. There the game puts a gateway into the wall. Its size and its look are guesses.

**What is changed on purpose.** Some streets behind the sea walls are lower than the highest tide. They are raised to at least 2.7 metres above map zero, so that the game does not flood them. Businesses have no names, so the game shows no real brands.

**Where to look:** [city/README.md](city/README.md), [terrain.py](tools/citydata/terrain.py), [footprints.py](tools/citydata/footprints.py), [roofs.py](tools/citydata/roofs.py), [classify.py](tools/citydata/classify.py), [trees.py](tools/citydata/trees.py), [outside.py](tools/citydata/outside.py), [far.py](tools/citydata/far.py), [plots.ts](src/world/build/plots.ts), [misread.ts](src/core/misread.ts), [gateways.ts](src/world/build/gateways.ts)

## Time, sun and moon

**The clock is the real one.** The game shows the time in Portsmouth, with British Summer Time, wherever you are in the world. You can move the clock. It always runs forward to the hour you choose, in about six seconds, so the sun never goes backwards. The date stays today, also when you choose an earlier hour, so the weather, the timetables and the season stay those of today.

**The sun and moon are calculated.** Standard astronomical formulas give their position in the sky for latitude 50.796 north and longitude 1.108 west. The sun is right to about 0.02 degrees and the moon to about half a degree, which is its own width. The part of the moon that is lit is also calculated, so a full moon in the game is a full moon outside.

Two examples from the game's own calculation, in local clock time:

| Day | Sunrise | Sunset |
|---|---|---|
| 30 December 2026 | 08:07 | 16:07 |
| 21 June 2027 | 04:51 | 21:22 |

No internet connection is needed for any of this.

**What is simplified.** The moon is drawn a little larger than in nature. The stars are scattered by a formula and do not form the real constellations, but they do turn around the celestial pole once in 23 hours 56 minutes, as they should.

**Where to look:** [sky-maths.ts](src/env/sky-maths.ts), [environment.ts](src/env/environment.ts), [sun-times.ts](src/ui/sun-times.ts), [sky.ts](src/world/render/sky.ts)

## Day and night

Everything here follows from the height of the sun above or below the horizon.

| Sun height | What happens |
|---|---|
| Above +6 degrees | Full daylight |
| +6 to -9 degrees | Daylight fades out through dusk, or in through dawn |
| About +2.5 to -3.5 degrees | The street lamps come on. Under thick cloud they start earlier, under a clear sky later. |
| -6 to -14 degrees | The stars appear, if there are gaps in the cloud |

- **Sky colours** come from a table for each sun height. It was made by eye from photographs of the Solent, so it is a painting and not a measurement.
- **Moonlight** is brighter when more of the moon is lit, and it casts the shadows at night.
- **Street lamps**, about 21,000 of them, stand along the streets that the map marks as lit. Their positions are a rule, one about every 28 to 35 metres, not a survey.
- **House windows** go dark between about 21:30 and 02:30, and light up again from about 06:00. A few stay lit all night.
- **Shops** in six cases out of ten close between about 17:30 and 18:45. The others, like food places and pubs, stay bright until 21:00 to 23:45. These are not real opening hours.

**Where to look:** [environment.ts](src/env/environment.ts), [atmosphere.ts](src/world/atmosphere.ts), [prepare.ts](src/world/build/prepare.ts), [facade-glsl.ts](src/world/render/facade-glsl.ts)

## Weather and temperature

**Live weather.** Your browser asks [Open-Meteo](https://open-meteo.com/), a free weather service, for the conditions in Portsmouth, on the south shore of Hayling Island, at Langstone and at Sandy Point. It asks when the game starts and every 15 minutes after that. The answer has the current values, an hourly forecast of three days, and the day before.

| Value | What it does in the game |
|---|---|
| Weather type | Clear, cloudy, overcast, fog, drizzle, rain, snow or thunder |
| Temperature | Coats or T-shirts, people on the beach, café tables in use, number of cyclists |
| Cloud cover | Clouds, strength of the sun, when the lamps come on |
| Rain and snow (mm or cm per hour) | Number of drops or flakes, umbrellas, wet streets, puddles, white roofs |
| Visibility | Thickness of the haze. Below 1,500 metres it becomes low fog, and ships sound their horns more often. |
| Wind speed, direction and gusts | Waves, flags, clouds, moored boats, the flight of the gull |

Changes fade in over 12 to 20 seconds. Streets get wet within about half a minute of rain and need about three minutes to dry, which is much faster than in reality.

**The wind helps you fly.** Wind that meets a sea wall or a tall building must go up, and the gull can ride on it, as real gulls do. On sunny days warm air also rises over land in slow columns. The gull feels only about a third of the sideways push of the real wind, because the full force would be no fun.

**When you move the clock,** the game uses the forecast for that hour, if there is one.

**When live data is missing,** the last answer is kept in the browser and used for up to 12 hours. After that, the game makes typical weather for the month from ten years of records, 2016 to 2025. The records come from ERA5, a European reconstruction of past weather. The start screen then says "typical for the month" and not "Live in Portsmouth".

| Month | Mean temperature | Hours with rain | Mean wind |
|---|---|---|---|
| January | 5.8 °C | 13 % | 5.0 m/s |
| April | 9.6 °C | 10 % | 4.4 m/s |
| July | 18.1 °C | 10 % | 4.2 m/s |
| October | 13.0 °C | 15 % | 4.8 m/s |
| December | 7.6 °C | 16 % | 5.3 m/s |

The typical weather changes in blocks of three hours, and it is warmest at about 15:00. It is made from the date, so all players without live data see the same day. It never contains snow, fog or thunder.

**Seasons.** Leaves turn from late September, fall in November and return in April, on the same dates each year. In winter the grass is duller. Lying snow appears only when live weather reports snow.

**From place to place.** The weather service gives different answers for the two sides of Langstone Harbour. In the city the values of Portsmouth count alone. On the way to the east, between Eastney and the middle of Hayling Island, the values of the three places there take over little by little: temperature, cloud, rain, sight, and the wind as a direction with a strength. So a shower over the island starts softly when you fly into it, and there is no line in the sky. The sea level is the same everywhere.

**What is simplified.** One value counts for the whole city. Lightning strikes at random during a thunderstorm and does not follow real strikes.

**Where to look:** [live.ts](src/env/live.ts), [field.ts](src/env/field.ts), [climate.ts](src/env/climate.ts), [weather.ts](src/world/render/weather.ts), [lift.ts](src/bird/lift.ts)

## Sea level, tides and waves

**The sea in the game rises and falls with the real one.** Two things work together:

1. **A tide model.** The tide is a sum of regular waves caused by the moon and the sun. The game uses seven of them. The largest has a period of 12 hours and 25 minutes and moves the sea about 1.4 metres up and down from the middle. The seven waves were fitted to 21 days of readings from the tide gauge at Portsmouth in December 2026. The typical error was 0.19 metres, mostly caused by the weather.
2. **The live gauge.** The browser reads the latest value of the same Environment Agency gauge (number E71839), which reports every 15 minutes. The difference between the gauge and the model is the push of wind and air pressure, called surge. The game adds it, and lets it fade over about a day when you move the clock.

Without the gauge the model works alone, so the times of high and low water stay about right. Heights are in metres above Ordnance Datum, the zero of British maps. In 2027 the model runs from about -1.9 to +2.4 metres.

**What the tide does.** It covers and uncovers beaches and mud flats, and leaves wet sand and weed behind. Pontoons, buoys and boats go up and down. People on the beach keep above the water. Fish bite more on a rising tide.

**Waves** depend on the wind, not on a wave buoy. Eight wave trains, 11 to 25 metres long, move at the correct speed for deep water. They grow with the wind and get smaller in shallow water. There is no swell from the open sea.

**The sea bed** is a model below the low-water line, because the laser cannot look through water. The channels are deep enough for the ships, but the depths are not those of a chart.

**Where to look:** [sky-maths.ts](src/env/sky-maths.ts) (`tideAt`), [environment.ts](src/env/environment.ts), [water.ts](src/world/water.ts), [terrain.py](tools/citydata/terrain.py)

## Traffic

**What is real.** The Department for Transport (DfT) publishes how many vehicles pass certain points on an average day. The game uses all 57 points in Portsmouth for 2025. The DfT counted 15 of them that year and estimated the other 42 from earlier counts and trends. The busiest is on the A27, with about 134,000 vehicles a day. Hayling Island has 17 points of its own.

**From counts to streets.** Each class of road has a usual daily flow. The nearby count points then move it up or down.

| Road class | Usual flow, vehicles per day |
|---|---|
| Motorway | 60,000 |
| Trunk road | 40,000 |
| Primary (A road) | 17,000 |
| Secondary (B road) | 11,000 |
| Tertiary | 6,500 |
| Residential street | 900 |

Residential streets always keep the usual value, because no official count covers them. To keep quiet streets from looking empty, the game treats every small street as if it had at least 500 vehicles a day, and every larger road as if it had at least 3,000.

**Hour by hour.** A table spreads the daily flow over 24 hours. It is a typical UK city pattern, not a Portsmouth count.

| | Busiest hour | Share of the day | Quietest hour |
|---|---|---|---|
| Monday to Friday | 17:00 to 18:00, with a second peak from 07:00 to 09:00 | 8.0 % | 02:00 to 03:00 |
| Saturday and Sunday | 12:00 to 13:00 | 7.9 % | 03:00 to 04:00 |

**Vehicle density.** The number of vehicles on a road follows from the flow and the speed:

> vehicles on the road = vehicles per hour x time that each one needs for the road

The game assumes 70 % of the speed limit as the average speed. For example, a road with 20,000 vehicles a day carries 1,600 in the busiest hour. At a limit of 30 mph, one kilometre of it then holds about 47 vehicles. The game adds a fifth to this and three more vehicles, so that quiet streets are not empty, and it removes some when a jam builds up.

Your device cannot draw a whole city of cars, so vehicles exist only around the gull. This is the real limit in busy places:

| Picture quality | Moving vehicles | People | Distance from the gull |
|---|---|---|---|
| Low | up to 18 | up to about 30 | 170 m |
| Medium | up to 32 | up to about 55 | 240 m |
| High | up to 52 | up to about 90 | 320 m |

**Types of vehicle.** On main roads the mix follows the counts:

| Type | DfT counts, 2025 | In the game, main roads |
|---|---|---|
| Cars and taxis | 80.0 % | about 79 % |
| Vans and ambulances | 14.8 % | about 15 % |
| Lorries | 2.9 % | 2.9 % |
| Buses | 0.7 % | by timetable, not by share: up to 4 near you by day, 2 in the evening |
| Motorcycles | 0.8 % | 0.8 % |
| Bicycles | 0.8 % | about 1.1 %, with e-bikes |
| E-scooters | not counted | 0.4 % |

Side streets have more bicycles and scooters and no lorries or buses. This part is a guess. Rain, cold and darkness keep cyclists at home. Between about 23:42 and 04:30 there are no buses, and there are more taxis. Vehicles have real sizes, such as 10.9 metres for a double-decker bus, and typical British paint colours.

**How they drive.** They keep to the left and follow each other with the Intelligent Driver Model, a well-known formula from traffic research (Treiber, Hennecke and Helbing, 2000). They respect speed limits, one-way streets, bus lanes, signals and zebra crossings.

**Parked cars** fill 74 % of the street spaces by day and 94 % at night. Car parks work the other way: 20 % at night and 70 % by day. These shares are estimates.

**Buses.** Routes 1, 2, 3, 7, 8 and 21 drive on their real streets and show their number and destination. Their end points and intervals come from the timetables of December 2026. The exact streets between the main points are worked out on the OpenStreetMap network, so a detail may differ. The evening intervals of routes 3 and 7 are estimates, and so are the colours and the choice of single or double deck. The game runs about twice as many buses as the timetable by day, because you stay for minutes and not for hours. Routes 30 and 31 go round [Hayling Island](#hayling-island). Other routes are missing, no bus shows where a real one is now, and no company is named. At The Hard Interchange buses stand in five of the ten mapped bays by day and in two at night.

**What is simplified.** No car has a destination: at each junction it picks a road, and busy roads are more likely. There are no live jams, roadworks or closures.

**Where to look:** [roads.py](tools/citydata/roads.py), [demand.ts](src/life/sim/demand.ts), [kinds.ts](src/life/sim/kinds.ts), [traffic.ts](src/life/sim/traffic.ts), [network.ts](src/life/sim/network.ts), [routes.ts](src/life/sim/routes.ts), [bends.ts](src/life/sim/bends.ts), [blinds.ts](src/life/draw/blinds.ts), [parking.ts](src/life/sim/parking.ts), [quality.ts](src/core/quality.ts)

## Trains and stations

**The times are real.** The trains follow the published timetable for 13 December 2026 to 15 May 2027 (table 18, all three operators), with separate days for Monday to Friday, Saturday and Sunday. The position of every train is worked out from the clock alone. So the 12:55 from Portsmouth Harbour calls at Portsmouth & Southsea at 13:00, Fratton at 13:04, Hilsea at 13:08 and Cosham at 13:13, every weekday, for every player. A normal weekday has 470 trains, with the empty ones.

**Around Christmas** the Saturday service runs from 29 to 31 December, as published. That there are no trains on 25 and 26 December, the Saturday service on 28 December and Sunday trains on Good Friday and the other bank holidays are assumptions. On 1 January the first train runs at about 06:20, as published. The extra late trains of New Year's Eve are missing.

**What is estimated.** The number of cars and many platforms come from working notices for autumn 2026. Where these do not fit, the game chooses: on Sundays 32 trains have a different length, and a good half of the weekday platforms at the Harbour are chosen. The seconds and the running speeds are estimates, and some trains wait a little longer at a station so that another can pass. Empty trains that bring stock to the terminal platforms are invented. The trains have general colours and no names. Delays, cancellations and engineering works are not shown, so please do not use the game to catch a train.

**The lines and platforms** follow OpenStreetMap, and their heights follow the survey of the ground. Canopies, shelters, lamps and signs are simplified. At the level crossing in Cosham High Street the lamps flash, the barriers close about 40 seconds before a train and the cars wait; the real barriers stay down for longer. There is no horn. People always use the footbridge.

**Where to look:** [src/rail/](src/rail), [tools/rail/](tools/rail), [stations.ts](src/landmarks/models/stations.ts), [railway.ts](src/world/build/railway.ts)

## Traffic signals

The signals stand where OpenStreetMap has them, and they use the British order: red, red and amber, green, amber, red. Their timings are invented, because no open source for them was found.

- Green lasts between 8 and 27 seconds, longer when more vehicles come. Amber lasts 3 seconds, red and amber 2.
- Roads that face each other get green together.
- People press the button and wait. The green figure lasts 7 seconds, and the crossing beeps.
- About a third of the separate crossings are pelicans, with a flashing amber light. Which ones is a guess.

**Where to look:** [signals.ts](src/life/sim/signals.ts)

## People

**This part is an estimate, and it shows a trend for the whole city, not real people.** The game uses no census, no mobile phone data and no footfall counters. It does not know how many people live in a street. It knows what is there, and it knows the hour and the weather. The number of people follows from those.

**Step 1: the place.** Every 20 metres of pavement, footpath and promenade has a score for five kinds of life: shops, evening, sea front, station and homes. A pedestrian street starts high and an ordinary street low. Each mapped place then adds to the ways around it.

| Place | Adds mostly to | Reach |
|---|---|---|
| Shop | shops | 34 m |
| Pub | evening | 40 m |
| Attraction | sea front | 70 m |
| Bandstand | sea front | 80 m |
| Station or ferry terminal | station | 120 m |

**Step 2: the hour.** Each kind of life has its own table for working days and for weekends. The busiest hours are:

| Kind of life | Working day | Weekend |
|---|---|---|
| Shops | 12:00 to 13:00 | 12:00 to 14:00 |
| Evening places | 19:00 to 20:00 | 20:00 to 21:00 |
| Sea front | 12:00 to 14:00, and 16:00 to 18:00 | 12:00 to 15:00 |
| Stations | 17:00 to 18:00, and 08:00 to 09:00 | 10:00 to 17:00 |
| Homes | 15:00 to 16:00, and 08:00 to 09:00 | 11:00 to 13:00 |

**Step 3: the weather.** Heavy rain removes half to four fifths of the people. The sea front reacts most: at 4 °C it has about 40 % of the people of a 21 °C day, and cloud and strong wind reduce it further.

**Population density.** A score of 1 at the busiest time means about 12 people walking on each kilometre. An ordinary residential street scores 0.4, so at most about 5 people for each kilometre. A pedestrian shopping street starts at about 26 and gets more from each shop. People who sit, queue or wait come on top. As with vehicles, only the surroundings of the gull are filled, up to the limits in the table above.

**What that gives in the game.** These are counts of people and moving vehicles around the gull, taken from the running game at medium quality on a Wednesday in July:

| Place | 13:00 | 21:00 | 03:00 | 13:00 in rain |
|---|---|---|---|---|
| Commercial Road, shopping street | 50 people, 24 vehicles | 27, 14 | 6, 3 | 28, 24 |
| Guildhall Walk, pubs and theatre | 33 people, 24 vehicles | 21, 14 | 5, 3 | 18, 24 |
| Clarence Esplanade, sea front | 8 people, 19 vehicles | 4, 11 | 2, 3 | 5, 19 |

**What they do.** They walk at 1.2 to 1.55 metres per second; older people walk more slowly and runners faster. They wait at bus stops, queue for food, sit outside pubs, push prams, walk dogs, use wheelchairs and fish from the sea walls. Groups appear on the beach only from 13 °C, and it is full from 21 °C.

**Joggers.** Many people run before work. On a working day most of them are out between 6 and 9 in the morning, on a free day about two hours later, and a smaller group comes after work. They like the sea front, the parks and quiet streets, and avoid the shops. At 07:30 on a dry spring day 5 to 11 of the people around the gull run at the sea front, in Victoria Park and in Old Portsmouth, 2 to 5 in ordinary streets; in the dark of December it is about two thirds of that, and in heavy rain less than half. On Saturdays around 9 more of them run along Southsea sea front, where several hundred people run five kilometres together each week. They wear shorts when it is mild, long sleeves and tights in the cold, and brighter colours in the dark. The hours are estimates.

**Walls.** Nobody walks through a house. The map draws a path as a thin line, and some lines touch a building. The game looks at the walls beside each path and moves the way of the people aside. Where there is no room, people take another way. They also keep off the railway: at the level crossing in Cosham they use the footbridge.

**What they wear.** The share of people in coats depends on how cold it feels, with wind and darkness included. Above about 15.5 °C hardly anybody wears one, in rain at least 70 % do. Near the naval base about one person in six is a sailor by day, and more at night. On Saturday afternoons many people near Fratton Park wear royal blue. The game has no fixture list, so every Saturday is treated as a match day.

**Where to look:** [demand.ts](src/life/sim/demand.ts), [walkways.ts](src/life/sim/walkways.ts), [walls.ts](src/life/sim/walls.ts), [people.ts](src/life/sim/people.ts), [spots.ts](src/life/sim/spots.ts), [person.ts](src/life/sim/person.ts)

## Boats and ferries

**Scheduled boats leave by the clock.** If the Gosport ferry leaves at 08:07 in the timetable, it leaves at 08:07 in the game. The position of every planned boat follows only from the date and the time, so two players see the same boat in the same place. The timetables were read on 30 December 2026. The sheet of the Gosport ferry is from January 2022 and was still the current one on that day. The timetables are part of the game and are not live, so delays and cancellations do not show.

| Service | Days | Departures from the Portsmouth side | First and last | Crossing |
|---|---|---|---|---|
| Harbour ferry to Gosport | Every day | 74, about every 15 minutes | 05:37 to 00:00 | 4 min |
| Hovercraft, Southsea to Ryde | Mon to Fri | 17, every 30 to 60 minutes | 06:50 to 18:45 | about 10 min |
| | Sat | 12, about hourly | 08:00 to 18:45 | |
| | Sun | 11, about hourly | 08:30 to 18:45 | |
| Fast catamaran, Harbour station to Ryde Pier | Mon to Fri | 17, about hourly | 05:10 to 22:45 | about 21 min |
| | Sat and Sun | 15, about hourly | 07:15 to 22:45 | |
| Car ferry to Fishbourne | Mon to Sat | 17, day and night | 03:00 to 23:59 | about 44 min |
| | Sun | 16, day and night | 03:00 to 23:59 | |
| Hayling ferry, from Eastney | Mon to Sat | 14, every 30 to 60 minutes | 07:55 to 18:00 | 3 min |
| | Sun | 13, every 20 to 60 minutes | 09:00 to 18:00 | |
| Large ferries to France, Spain and the Channel Islands | Every day | 3 or 4 | 07:45 to 23:00 | sail out of sight |

The return trips have their own published times. None of these boats runs on 25 December.

**Different seasons:**

- **Catamaran:** 21 departures on Saturdays and Sundays from 24 July to 29 August, and a Christmas timetable from 21 December to 3 January.
- **Car ferry:** 24 departures on Mondays and Fridays from 22 March to 26 September, and 19 a day from 29 December to 3 January.
- **Hovercraft:** 13 departures on working days from 26 to 31 December, and none on 1 January. The winter times are used all year, see the known limits below.
- **Hayling ferry:** the winter times are used all year. On bank holidays it runs as on a Sunday. On 24 December the last boats leave the island at 16:40 and Eastney at 17:00, and from 25 December to 3 January no boat runs. This comes from the operator's notice for Christmas 2026, and the game uses it for later years too until there is a new one.
- **Not included:** the extra catamaran trips on bank holidays, and the holiday hours of the Gosport ferry, see below.

**Known limits, accepted for this version.** Two parts of the timetables differ from reality. They are recorded here on purpose and are not open faults:

1. **The hovercraft keeps its winter timetable in summer.** On 30 December 2026 we found published times for the winter only. From spring to autumn the real hovercraft can leave at other times than the one in the game.
2. **The Gosport ferry has no holiday timetable.** Around Christmas and New Year the real ferry runs to special hours. The game uses the normal timetable on these days, with one exception: on 25 December no ferry runs.

Anyone with reliable times for these days can add them in [timetable.ts](src/life/sim/timetable.ts).

**What is only typical for the large ferries.** The times come from one week in January 2027. The game has one berth for them, so some ships of a busy day are missing. The ships have no names and are general models.

**How the boats move.** The routes follow the ferry lines in OpenStreetMap, moved slightly to fit the quays. The game knows how many boats each service needs, and it gives every departure a boat that is really there: three car ferries, two catamarans, one hovercraft, one harbour ferry at work with two spare. The harbour rules apply: about ten knots inside the harbour, big ships keep to the right of the main channel, and boats under 20 metres use the small boat channel. A smaller boat waits for a bigger one, so it can leave a little late. Two large ships never meet in the narrow entrance.

**Other boats are invented**, with habits that suit the harbour. They change with the date, and they show no real movements.

| Boat | Habit in the game |
|---|---|
| Naval ship | Goes out on about two of three working days, seldom at weekends: out in the morning, back in the afternoon |
| Cargo ship | Calls on six days out of ten |
| Tug | Meets each big ship at the entrance |
| Harbour patrol | Nine rounds a day |
| Fishing boats | Two boats from the Camber, six trips a day in total |
| Cruising yachts | Four; most days from April to October, seldom in winter |
| Sailing yachts in the Solent | Up to ten. None at night, in fog, in heavy rain, or in wind above 15 m/s. Fewer on cold days and on working days. |

**Where to look:** [timetable.ts](src/life/sim/timetable.ts), [boats.ts](src/life/sim/boats.ts), [lines.ts](src/life/sim/lines.ts)

## Marinas and moorings

The pontoons are mapped, the boats are not. A program goes along each pontoon and puts a boat wherever there is room, with enough water and a free way out. About three quarters of the places are in use, a little more in Port Solent. This gives about 2,600 moored boats between 6 and 19 metres long:

| Marina | Boats in the game |
|---|---|
| Haslar Marina | 840 |
| Gosport Marina | 462 |
| Port Solent | 411 |
| Royal Clarence Marina | 264 |
| Southsea Marina | 203 |
| Northney Marina, Hayling Island | 154 |
| Mill Rythe, Hayling Island | 90 |
| Sparkes Marina, Hayling Island | 71 |

The numbers come from the game, not from the marinas. Port Solent has more motor boats, the others mostly sailing yachts. About one boat in sixteen has a light on at night. The boats float with the tide and stand on the mud where it dries out. Another 48 yachts lie on moorings in the upper harbour and in Langstone Harbour, and they swing with the wind.

The small jetties in Port Solent are on no map, so their places are estimates.

**Where to look:** [berths.ts](src/world/render/berths.ts), [decks.ts](src/world/render/decks.ts), [boats.ts](src/life/sim/boats.ts)

## Wildlife

The animals are placed by habit and season. No bird counts are used. The seals of the two harbours follow public counts, see [Hayling Island](#hayling-island).

| Animal | Where and when |
|---|---|
| Herring gulls | On beaches, roofs and lamps. They face into the wind, and they follow fishing boats. |
| Pigeons | Near people, on pavements and squares |
| Brent geese | October to March, on Southsea Common, Canoe Lake, Milton Common and Farlington Marshes. The real ones fly in from the Arctic for the winter. |
| Swans | On Canoe Lake: 14 in winter, 6 in summer |
| Starlings | In a dancing cloud over the two piers at dusk, October to March |
| Cormorants | On posts in the water, drying their wings |
| Songbirds | Only heard. Loudest around sunrise in spring, with robins in winter. |
| Fish | Mullet and bass in the harbours; mackerel, bass and sand eels outside in summer. More of them at dawn, at dusk and on a rising tide. |

**Your gull** is a herring gull at life size: 62 cm long with a wingspan of 1.42 metres. From October to February it has the streaked head of a winter adult. It flies faster than a real gull, so that the city does not take all day to cross.

The trained hawk that comes for a very naughty gull is a joke. It circles in front of you before it dives. So is the name of your gull, Pompey Billy (Pompey is what everybody here calls the city and its football club), and so are the twelve "Have you seen Pompey Billy?" posters. No such posters hang in the real city. Their telephone number, 01632 960 142, is from the range that [Ofcom keeps for drama](https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama), so it belongs to nobody.

**Where to look:** [wildlife.ts](src/life/sim/wildlife.ts), [shoals.ts](src/life/sim/shoals.ts), [town.ts](src/audio/town.ts), [src/bird/](src/bird), [poster-rule.ts](src/ui/poster-rule.ts)

## Landmarks and lights

The game has 60 landmarks, each with a postcard, a fact and a link to an official or informative page. Four of them are on [Hayling Island](#hayling-island). The facts were checked between 30 December 2026 and 1 January 2027. The models are made by hand in code, with positions and outlines from the map and heights from the survey.

- **The Spinnaker Tower** is 170 metres high. Its shape follows the three-dimensional parts that mappers measured. At night the game always lights it in purple.
- **The Guildhall** changes its colours after dark, as its real lamps can. The game goes through purple, magenta, blue, teal and amber in just under seven minutes. The order and the timing are invented.
- **HMS Victory** is shown with her full masts and rigging. The real ship is under repair until 2033: she has been under scaffolding since 2021, and her masts came down in 2026.
- **The grey ships in the naval base** show only the general shape of their kind. They are not real ships, and the game does not know which ships are in port.
- **Fratton, Cosham and the north** have models of their own: St Mary's Church, the Carnegie Library, the old gaol, Fratton Station, Lakeside North Harbour, Queen Alexandra Hospital, St Philip's Church, Wymering Manor, Hilsea Lido, the Mountbatten Centre, Great Salterns Mansion and Port Solent. Outlines and heights are real, and the main materials follow photographs. Window grids, small ornaments, the colour strips of the hospital and the height of the gaol's outer wall are estimates. The newest emergency department of the hospital is not shown.
- **Portchester Castle** stands across the water, just outside the area of the game. You can see it and collect its postcard, but you cannot land on it.
- **The supermarkets** stand where real ones stand, with their real outlines and heights. Their fronts are simplified, and they carry no names on purpose.
- **The police station at 259 Highland Road** is open in the game. The real one was built in 1932 as the office of the Eastney bus and tram depot, was a police station from 1994 to 2016, and is now flats. Its stone porch follows a photograph; the sign, the blue lamp and the officer are invented. The local team works from the fire station in Somers Road.

**Where to look:** [catalogue.ts](src/landmarks/catalogue.ts), [models/](src/landmarks/models), [glow.ts](src/landmarks/glow.ts), [hues.ts](src/landmarks/hues.ts)

## Hayling Island

Hayling Island is the second part of the map. It is made with the same sources, the same rules and the same scale as Portsmouth, and it has files of its own. They load when the gull flies towards the island, so the first visit to the city is no larger than before. From then on both are one world: one sea, one clock, one map, and streets that go on across the bridge.

The area has the whole island, Langstone Harbour, the western side of Chichester Harbour and the waterfront of Langstone. Thorney Island, East Head and the streets of Havant behind the motorway are only a background.

**What is measured or mapped**

| Part | How it is made |
|---|---|
| Ground | One height every 10 metres from the laser survey of 2022, with the mud flats and the sand banks at low water |
| Buildings | 5,601 outlines from OpenStreetMap and 6,092 from the survey, where the map has none. About 3,400 more, outside the area, are plain boxes. |
| Trees | 18,000, chosen in the same way as in the city. East of Black Point the survey of 2020 has no tree heights, so there are only a few. |
| Streets and paths | 344 km. The fields, holiday parks and allotments are where the map has them. |
| Traffic | 17 official count points for 2025. At Langstone, on the only road to the island, about 26,000 vehicles pass on a day, in West Town about 6,800. |

**Buses, ferry and railway**

- **Buses 30 and 31** go round the island in both directions, from Havant over the bridge. Their streets come from OpenStreetMap and their intervals from the timetable of January 2027. In the evening they come less often, and on Sundays once an hour. Havant itself is outside the map, so they turn at the large roundabout north of Langstone.
- **The ferry from Eastney** keeps to its published times, as before. On bank holidays it now runs at its Sunday times, and it rests from 25 December to 3 January. The gull can ride across on its roof.
- **The small seafront railway** runs on the days and at the times of its published timetable: Wednesdays, Saturdays and Sundays, and every day in the Hampshire school holidays, every 45 minutes from 10:00. Its track, its stops and the outline of its shed are mapped, and its narrow gauge of 61 centimetres is real. The trip of 12 minutes, the stop of 40 seconds, the way in and out of the shed and the rule that it stays in during a gale are estimates, and so are the school holidays after the summer of 2027. The engine, the carriages, their colours and the guard are invented.

**Pubs and the beach**

- **Seven pubs serve food at their published hours**, read on 1 January 2027. Guests outside have a plate only while the kitchen is open. The pubs have no names in the game. One that has been shut for a long time has no guests.
- **On warm days people lie on the beach**, and on cold days nobody does. How many there are is an estimate.
- **From May to September no dog walks along the main beach.** That is an order of the council. It ends on 30 April 2027 and the next one was not published when we looked, so the game goes on with the same dates.

**Animals on the shore**

| Animal | Where the game gets it from | What is a guess |
|---|---|---|
| Harbour seals and grey seals | Their number for each month is the mean of public counts from 2009 to 2019 in both harbours. Pups in June and July and the change of the coat in August follow reports. | There are more seals today than in those years. They lie on the mud from about two hours before low water to three hours after it: that is our reading of counts from other places. |
| The place of the seals | In Langstone Harbour the sand bank that older reports name | In Chichester Harbour the place is invented on purpose. Nobody publishes the real one, so that the seals have their peace, and neither do we. |
| Porpoises and dolphins | Their months, their group sizes and the calm sea that one needs to see a fin | How often they come. In real life they are rare, a few reports in a year. In the game they come much more often, or nobody would ever meet one. |
| Brent geese, curlews, oystercatchers, terns | Season, tide and the kind of shore | Their numbers |

In real life everybody is asked to stay 100 metres away from seals on the mud. In the game they lift their heads when the gull comes low, and they go into the water when it comes too close. The panel of the sea mammal watch shows the next low water. It comes from the tide model.

**Windsurfers** go out off West Beach by day when a real one could: wind between about 3.5 and 14 metres per second from the sea or along the beach, good sight and no thunder. Who goes out on which day, how many they are and when they fall is invented. So is a gull that stays on the board.

**The trails.** The Hayling Billy Trail follows the real line of the old railway, which closed in 1963, and its four short stories are true. The Second World War trail has the subjects of six real information boards. The places of most of the boards in the game are estimates, and we do not know if all six still stand.

**The four postcard places and what belongs to them**

| Place | Measured or mapped | Modelled |
|---|---|---|
| Sinah Common Battery | Position and size of the gun rings in the survey | The plaque, the wear of the concrete |
| Mulberry Caisson | Its place, direction, walls and heights in the survey | The broken edges and the lean of the three pieces |
| Chichester Harbour, at Black Point | The coast, the sailing club, the landing posts | The ground of the boat park |
| Langstone Bridge | The line of the road, 29 spans, and nearly 50 concrete feet of the old railway bridge | The shape of the columns, the wear of the feet |
| The old signal, the halt, the mill, the church with its yew, the war memorial, the memorial to the beach scouts | Position and outline | Small parts: the arm and the ladder of the signal, windows, headstones, benches, the limbs of the yew |

**What is not there:** the summer boat to East Head, kite surfers, the inside of the seafront theatre, and a tide gauge for Langstone. The gauge of Portsmouth counts for both harbours. In reality the tide at the head of a harbour comes a little later than at its mouth.

**Where to look:** [areas.py](tools/citydata/areas.py), [areas.ts](src/core/areas.ts), [town.ts](src/life/town.ts), [kitchens.ts](src/life/sim/kitchens.ts), [routes.ts](src/life/sim/routes.ts), [seafront-times.ts](src/rail/seafront-times.ts), [src/life/shore/](src/life/shore), [hayling-places.ts](src/landmarks/hayling-places.ts), [outing-rules.ts](src/ui/outing-rules.ts)

## Christmas, New Year and Bonfire Night

The city celebrates three times a year. All three follow the clock of the game, so they come and go with the real date. Hayling Island has [dates of its own](#events-on-hayling-island). If you prefer the map without them, switch off **Decor and events** in the menu. This one switch takes away the decorations, the fireworks, the races and the parade.

The button **Events** beside that switch plays the three of them and the Race Week of Hayling Island again at any time of the year. The clock goes to the nearest real date, so it is the same show with the same decorations, and it ends with **Back to now** (or **Skip** at New Year). Three things are different from the real evening: the weather is always dry, with the usual temperature and wind of the month; the clock stands still while the game is paused; and the gull starts on a roof with a good view, or at Race Week on the boat of the race committee. For any other date, open the game with a date and a time in its address, for example `?time=2026-12-20T18:00`.

### Christmas, 18 November to 5 January

The dates are our choice. They begin at about the time when the real lights go on and end on Twelfth Night.

| Place | What is there | What we changed or guessed |
|---|---|---|
| HMS Warrior | About 1,000 lights along the masts and yards, and a star 2.5 metres wide | Some extra strings of lights |
| Gunwharf Quays | A tall tree, a canopy of lights and a big wheel | Exact places and the number of bulbs |
| Commercial Road | The Christmas market with its wooden stalls | The order of the stalls. They have no names. |
| Guildhall Square | An ice rink | 34 by 22 metres instead of about 45 by 25, to fit between the things that stand there |
| Palmerston Road, Cosham, the Hot Walls | Trees and lights | Exact places |
| Southsea Castle | Blue light on the walls | Its strength |
| London Road and Fratton Road | Strings of lights across the street | An estimate |
| Houses | About one front in eleven has lights | Chosen by chance |

Most colours, the hours of the light show and the number of bulbs are estimates. The Spinnaker Tower keeps its usual look and has no Christmas decorations.

### New Year

At midnight GMT on 1 January fireworks rise all over the city for two minutes, in every year, for everybody who is flying at that moment. This is the party of the game, not a copy of a real display: Portsmouth has no show like it, and nothing in it is measured. The rockets start from a pattern of about 200 places, most of them where no one could light a firework. Far bursts are drawn with fewer stars. The words "Happy New Year!" come with the first burst, and **Skip** at the lower right ends the show for this year.

### Bonfire Night

On the evening of the council's display the game shows fireworks over Southsea Common.

- **Real:** the event, its start at 19:00, its length of 20 minutes, and that the evening had a funfair, a night market and a stage. The dates of the known years are in a table; other years use the first Wednesday of November, which fits most of them.
- **Estimated:** the place on the promenade from where the fireworks rise (within about 300 metres), the height of the bursts (about 75 to 125 metres), their colours and order, and the shapes and places of the stalls, the stage and the big wheel.
- **Our own:** the programme. It copies no real show.
- **Simplified:** up to 600 figures stand for the roughly 12,000 people that the council plans for. The promenade and the road are not closed, so traffic still runs. There is no bonfire, because we found no sign of one at this event.

The bang arrives later than the flash, by the distance divided by 343 metres per second, as it does outside. With *reduced motion* set on your device, the fireworks are fewer and slower, and nothing twinkles or blinks.

### Events on Hayling Island

They load only when the island is there and the gull is near enough to see them.

| Event | Real | What we changed or guessed |
|---|---|---|
| Race Week, off Sandy Point in Chichester Harbour | The dates: 10 to 14 August 2026, and 16 to 20 August 2027, which the club still calls provisional. The first start at 10:00 on the first day, and about 270 boats on that day in 2026. No rule for the date is published, so a year that is not in our table has no Race Week. | The later starts, the course and the end of the day. 270 boats sail at high quality, 150 at medium and 70 at low. They copy no real class of boat and have no names or numbers, and nobody counts the results. |
| Club races at the same place | Wednesday evenings from April to early September and Sundays from March to December, with the Sunday start near high water | The start on Wednesdays is always at 18:30, and one day in six has no race, because the club says "most". There are 9 to 14 boats. |
| Remembrance parade, second Sunday of November | It leaves Hollow Lane at 10:40, goes along Elm Grove to the war memorial in St Mary's Road, and on to St Mary's Church. The same in the notices of 2022, 2024 and 2025. | The pace, the order, the 20 to 36 people and the end. We know the place of the memorial but not its form, so a plain stone stands there all year, a few metres beside the mapped point. |
| Christmas lights in Mengham | That there are lights in the village centre, and that they came on on the first Saturday of December in 2025 | Nine strings over Elm Grove and Mengham Road, and the same first day for other years |
| The Tree of Light in Northney | A yew in the churchyard of St Peter's, lit until 6 January | The number of bulbs and the way they go round. We took the one yew of this churchyard that a register of old yews knows. |

**The boats race by rule, not by script.** Each one tacks up against the wind of the moment and comes back with it, keeps the marks on its left, gives way to the others and stays in deep water. They come out only by day, in good sight and in a wind between 1.5 and 12.5 metres per second, and go home when the weather turns. Race Week from the **Events** list always has enough wind to sail.

**The parade is quiet.** It has no score, no joke and nothing for the gull to take. At eleven nobody moves for two minutes, and then they lay the wreaths, which stay until the end of the day. The cars wait for them.

The New Year fireworks belong to the city, and you can see them from the island across the harbour. The island has more in real life than the game shows: the carnival, the kite festival, the swim on Boxing Day and the fireworks of the funfair are not there.

**Where to look:** [calendar.ts](src/festive/calendar.ts), [island.ts](src/festive/island.ts), [src/festive/christmas](src/festive/christmas), [src/festive/new-year](src/festive/new-year), [src/festive/bonfire](src/festive/bonfire), [src/festive/racing](src/festive/racing), [src/festive/parade](src/festive/parade), [events.ts](src/ui/events.ts)

## Sound and voices

**The gull calls are real.** They come from two public domain recordings of herring gulls, made in the USA in 1998 and 1999. The voices come from a speech model, and everything else is made by code.

Many sounds still follow real life:

- **Thunder** comes after the flash, at the speed of sound: about three seconds for each kilometre.
- **The sea** sounds different on shingle, sand, mud and walls. It is louder on open shores and with wind from the sea.
- **The Guildhall clock** strikes the quarters and the hours with the Westminster chimes.
- **Church bells** ring at four churches before Sunday service, from 09:30, and on Saturday at 14:00, as for a wedding. The bells change places in the way English ringers do it. The times are invented.
- **The wind** gets louder with the speed of the gull, with the gusts and with the height. How loud it is against the sea and the streets is a choice for the listener, not a measurement.
- **Rigging** taps against the masts in the marinas, faster in more wind.
- **The hum of the city** is loudest near the roads with the most traffic, and it follows the rush hours.

**The voices are synthetic.** A speech model made 143 short lines in ten voices, from written descriptions such as "a dock worker from Portsmouth". Most have a southern English accent, close to Estuary English. There is also a refined lady from Southsea, an angler with a slight Hampshire burr and an Italian tourist. No real person was recorded or copied, and the accents are the best attempt of the model. A local ear will hear that.

**Where to look:** [ambience.ts](src/audio/ambience.ts), [sea.ts](src/audio/sea.ts), [lines.json](tools/audio/lines.json), [CREDITS.md](public/audio/CREDITS.md)

## What is not real

In short, these things are invented or missing:

- **No live positions.** No boat, bus, train, aircraft or car in the game shows where a real one is now.
- **No real people.** Nobody is counted, tracked or copied.
- **No other events.** Apart from Christmas, New Year, Bonfire Night and the [events on Hayling Island](#events-on-hayling-island), the game knows nothing about football fixtures, concerts, races, road closures or ship visits.
- **Traffic signal timings, opening hours and bell times** are plausible but made up. Only the food hours of the pubs on Hayling Island are real.
- **House fronts** are guesses. Your own front door probably has the wrong colour.
- **Inside** of buildings there is nothing.
- **Outside Portsmouth, Hayling Island and their harbours** there is only scenery for now, and a strong wind turns the gull back. In the Solent the gull can fly out to the three sea forts.
- **The gull** flies too fast, never gets tired and has a very good digestion. Its name and its posters are made up.

## How fresh the data is, and how to update it

| Data | State | How it changes |
|---|---|---|
| Weather | Live, every 15 minutes | By itself |
| Tide gauge | Live, every 15 minutes | By itself |
| Sun, moon, tide model | Calculated for any date | Never needs an update. A longer series of gauge readings would improve the tide model ([sky-maths.ts](src/env/sky-maths.ts)). |
| Map | 30 December 2026, Hayling Island 1 January 2027 | Download it again and rebuild the city |
| Laser survey | 2022, and 2020 for trees | Rebuild when a new edition appears. Newer buildings have a usual height for their type. |
| Traffic counts | 2025 | Change the year in [download_counts.py](tools/citydata/download_counts.py) and rebuild |
| Boat timetables | Read on 30 December 2026 | Edit the tables in [timetable.ts](src/life/sim/timetable.ts) by hand. This is the part that ages fastest. |
| Train timetable | Valid from 13 December 2026 to 15 May 2027 | Build the table again from the next printed one with [tools/rail](tools/rail) |
| Bus timetables | Read in December 2026 and on 1 January 2027 | Edit the table in [routes.ts](src/life/sim/routes.ts) by hand |
| Small seafront railway | Timetable read on 1 January 2027 | Edit [seafront-times.ts](src/rail/seafront-times.ts) by hand |
| Food hours of the pubs on Hayling Island | Read on 1 January 2027 | Edit [kitchens.ts](src/life/sim/kitchens.ts) by hand |
| Months without dogs on the main beach of Hayling Island | Order of the council until 30 April 2027 | Edit [part.ts](src/life/sim/part.ts) when the next order is out |
| Seal counts | 2009 to 2019 | Edit [almanac.ts](src/life/shore/almanac.ts) when newer counts are open |
| Average weather | 2016 to 2025 | Edit the table in [climate.ts](src/env/climate.ts) |
| Landmark facts | 30 December 2026 to 1 January 2027 | Edit [catalogue.ts](src/landmarks/catalogue.ts) |
| Dates of the fireworks | Known for 2022 to 2026 | Edit the table in [calendar.ts](src/festive/calendar.ts) when the council announces a new date |
| Dates of Race Week | Known for 2026, provisional for 2027 | Edit the table in [island.ts](src/festive/island.ts) when the sailing club publishes its calendar |

The commands for a rebuild of the city are in [city/README.md](city/README.md#how-to-build-it-again). A rebuild needs Python, about 5 GB of disk space and up to half an hour. If you improve the map in [OpenStreetMap](https://www.openstreetmap.org/), your change can reach the game with the next rebuild, and every other user of the map gets it too.

Local knowledge is very welcome. If a street, a boat or an accent is wrong, please open an [issue](https://github.com/vamsi-karnam/fly-portsmouth/issues).

## Sources and licences

The main sources are OpenStreetMap contributors, the Environment Agency, the Department for Transport, Open-Meteo, the Copernicus Climate Change Service, the seal counts of the Solent and the timetables of the boat, train and bus operators. The full list, with the required credits and licences, is in [DATA-LICENCES.md](DATA-LICENCES.md). The sound credits are in [CREDITS.md](public/audio/CREDITS.md).

This project is not official. No organisation that it shows or names has made, approved or supported it.
