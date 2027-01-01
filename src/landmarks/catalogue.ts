/**
 * Facts about every landmark, for postcards, labels and the map.
 *
 * Each fact has a source in the comment above the entry. All links were opened on 30 December 2026.
 * Positions are metres in the game frame (x east, z south), corrected with the official OSTN15 grid.
 * Keep each text below 220 characters.
 */
export type LandmarkKind = 'tower' | 'ship' | 'museum' | 'history' | 'church' | 'stage' | 'sport' | 'travel' | 'seaside' | 'fort' | 'shopping' | 'civic' | 'statue';

export interface LandmarkInfo {
  id: string;
  name: string;
  /** Short true description in the voice of a postcard. */
  text: string;
  /** Page for visitors: the official site, or the page of the city's tourist office. */
  link: string;
  x: number;
  z: number;
  /** Distance in metres at which the player has clearly seen the place. */
  radius: number;
  kind: LandmarkKind;
  /** Id of the model that shows this place. Null when there is no model; `reason` then says why. */
  model: string | null;
  reason?: string;
  /** Only when the source is clear about it. */
  opening?: string;
}

const VISIT = 'https://www.visitportsmouth.co.uk/listing';
const WALK = 'https://www.visitportsmouth.co.uk/explore/millennium-promenade';

export const CATALOGUE: readonly LandmarkInfo[] = [
  // ------------------------------------------------------------------ Gunwharf Quays
  {
    // 170 m, opened 18 October 2005, view decks at 100, 105 and 110 m, name chosen in a public vote:
    // https://en.wikipedia.org/wiki/Spinnaker_Tower
    id: 'spinnaker-tower', name: 'Spinnaker Tower', model: 'spinnaker-tower', kind: 'tower', x: -69.35, z: 64.43, radius: 420,
    text: 'A 170-metre sail above the harbour, open since 2005. The people of Portsmouth chose the design. From the decks, about 100 metres up, you can see the Isle of Wight.',
    link: 'https://spinnakertower.co.uk/',
  },
  {
    // 29 storeys, finished 2008-09, nickname: https://en.wikipedia.org/wiki/No_1_Gunwharf_Quays
    id: 'lipstick', name: 'No. 1 Gunwharf Quays, "the Lipstick"', model: 'lipstick', kind: 'tower', x: 279.6, z: 74.9, radius: 300,
    text: 'Twenty-nine storeys of blue glass with a slanted top. One look at it and you will know why everyone in town calls it the Lipstick.',
    link: `${VISIT}/gunwharf-quays/27233101/`,
  },
  {
    // Opened 28 February 2001 on the site of HM Gunwharf, later HMS Vernon: https://en.wikipedia.org/wiki/Gunwharf_Quays
    id: 'gunwharf-quays', name: 'Gunwharf Quays', model: 'gunwharf-quays', kind: 'shopping', x: 5, z: 95, radius: 220,
    text: 'The Navy once stored its cannons here. Since 2001 it has been all shops, cafes and boats. The food is excellent, if you are quick.',
    link: 'https://www.gunwharf-quays.com/en',
  },
  {
    // Grand Storehouse of 1811-14; north wing and clock tower lost in the Blitz and rebuilt:
    // https://en.wikipedia.org/wiki/Gunwharf_Quays (HM Gunwharf section). Gallery: https://aspex.org.uk/
    id: 'vulcan-building', name: 'The Vulcan Building', model: 'vulcan-building', kind: 'history', x: 99.8, z: 234.4, radius: 170,
    text: 'The Grand Storehouse of the old Gun Wharf, from the days of Napoleon. The Blitz took its clock tower and north wing. Both are back, and there is an art gallery inside.',
    link: 'https://aspex.org.uk/',
  },
  // ------------------------------------------------------------------ Historic Dockyard
  {
    // In dry dock since 1922, oldest naval ship still in commission, flagship at Trafalgar: https://en.wikipedia.org/wiki/HMS_Victory
    // Masts taken down in 2026 for repair, planned to return in 2033:
    // https://www.nmrn.org.uk/news/hms-victory-invites-visitors-inside-bold-new-phase-ps42m-conservation-project
    // The game shows the classic view with all masts and rigging.
    id: 'hms-victory', name: 'HMS Victory', model: 'hms-victory', kind: 'ship', x: -155.5, z: -621.5, radius: 260,
    text: 'Nelson’s flagship at Trafalgar, and the oldest naval ship in the world still in commission. A long repair is under way, so the real masts are ashore. Here she wears them all.',
    link: 'https://historicdockyard.co.uk/attractions/hms-victory/',
  },
  {
    // Launched 29 December 1860, first armour-plated iron-hulled warship (with HMS Black Prince), in Portsmouth since 1987:
    // https://en.wikipedia.org/wiki/HMS_Warrior_(1860)
    id: 'hms-warrior', name: 'HMS Warrior', model: 'hms-warrior', kind: 'ship', x: -128.5, z: -230.6, radius: 260,
    text: 'Launched in 1860 with iron armour, sails and a steam engine. She was the pride of the fleet, and she never had to fire a shot in anger.',
    link: 'https://historicdockyard.co.uk/attractions/hms-warrior/',
  },
  {
    // Sank 19 July 1545, raised 11 October 1982, museum opened 31 May 2013: https://en.wikipedia.org/wiki/Mary_Rose
    id: 'mary-rose', name: 'Mary Rose Museum', model: 'mary-rose', kind: 'museum', x: -111.6, z: -673.2, radius: 220,
    text: 'Henry VIII’s warship sank in 1545 and came up again in 1982. She rests inside this dark timber oval, next to the dock of HMS Victory.',
    link: 'https://maryrose.org/',
  },
  {
    // Dockyard wall 1711: https://www.hmdb.org/m.asp?m=131297 . Porter's Lodge about 1708, oldest building in the yard:
    // https://historicengland.org.uk/listing/the-list/list-entry/1244584
    id: 'victory-gate', name: 'Victory Gate and Porter’s Lodge', model: 'victory-gate', kind: 'history', x: 19.5, z: -324.5, radius: 150,
    text: 'The old way into the dockyard. The Porter’s Lodge beside it dates from about 1708, and it is the oldest building in the yard.',
    link: 'https://historicdockyard.co.uk/',
  },
  {
    // Boathouse 6 of 1845 beside the mast pond, Boathouse 4 begun 1937, boat building skills taught there:
    // https://en.wikipedia.org/wiki/HMNB_Portsmouth and https://en.wikipedia.org/wiki/Portsmouth_Historic_Dockyard
    id: 'boathouses', name: 'Dockyard Boathouses', model: 'boathouses', kind: 'history', x: 5, z: -400, radius: 170,
    text: 'Timber sheds on stilts around the old mast pond. In Boathouse 4, people still learn to build and repair wooden boats.',
    link: 'https://historicdockyard.co.uk/attractions/boathouse-4/',
  },
  {
    // Opened 1930, copy of the tower lost in the fire of 1913; harbour control works there: https://en.wikipedia.org/wiki/HMNB_Portsmouth
    id: 'semaphore-tower', name: 'Semaphore Tower', model: 'semaphore-tower', kind: 'history', x: -201.7, z: -400, radius: 220,
    text: 'The first tower burned down in 1913, so this one opened in 1930. The people who watch over every ship in the harbour work here.',
    link: 'https://historicdockyard.co.uk/',
  },
  {
    // Storehouses 9, 10 and 11 built 1764-85: https://en.wikipedia.org/wiki/HMNB_Portsmouth
    id: 'storehouses', name: 'The Great Storehouses', model: 'storehouses', kind: 'museum', x: -153.9, z: -477.9, radius: 180,
    text: 'Three long brick storehouses, built between 1764 and 1785. Look for the white clock tower in the middle. The Navy’s own museum is inside.',
    link: 'https://historicdockyard.co.uk/attractions/national-museum-of-the-royal-navy/',
  },
  {
    // Home base for two thirds of the surface fleet: https://en.wikipedia.org/wiki/HMNB_Portsmouth . The ships in the game are not real ones.
    id: 'naval-base', name: 'Naval Base', model: 'carrier', kind: 'ship', x: -341, z: -1001, radius: 420,
    text: 'Two thirds of the Royal Navy’s surface ships call Portsmouth home. There are nearly always a few tall grey masts along the jetties.',
    link: `${VISIT}/royal-navy-museums/27118101/`,
  },
  {
    // Opened 2 October 1876: https://en.wikipedia.org/wiki/Portsmouth_Harbour_railway_station
    id: 'harbour-station', name: 'Portsmouth Harbour Station', model: 'harbour-station', kind: 'travel', x: -30, z: -70, radius: 170,
    text: 'The end of the line, quite literally: the platforms have stood on a pier above the water since 1876. Boats to the Isle of Wight leave from next door.',
    link: 'https://www.nationalrail.co.uk/stations/portsmouth-harbour/',
  },
  {
    // Company from 1883; watermen worked the route for centuries: https://en.wikipedia.org/wiki/Gosport_Ferry
    id: 'gosport-ferry', name: 'Gosport Ferry', model: 'gosport-ferry', kind: 'travel', x: -608, z: 160, radius: 200,
    text: 'The quick way across the harbour. Watermen rowed people over for centuries, and the green and white ferries still go back and forth all day.',
    link: 'https://gosportferry.co.uk/',
  },
  // ------------------------------------------------------------------ Old Portsmouth
  {
    // Founded about 1180, dedicated 1188, wooden cupola added 1703, completed 1991: https://en.wikipedia.org/wiki/Portsmouth_Cathedral
    id: 'portsmouth-cathedral', name: 'Cathedral of St Thomas', model: 'portsmouth-cathedral', kind: 'church', x: 229, z: 627.3, radius: 170,
    text: 'The oldest part has stood since the 1180s, and the newest was only finished in 1991. Sailors have steered by the lantern on its tower for three hundred years.',
    link: 'https://portsmouthcathedral.org.uk/',
  },
  {
    // Begun 1418, stone tower of the 1490s: https://www.visitportsmouth.co.uk/listing/the-round-tower/178983101/
    // Chain across the harbour mouth: https://en.wikipedia.org/wiki/Round_Tower_(Portsmouth)
    id: 'round-tower', name: 'Round Tower', model: 'round-tower', kind: 'fort', x: -89.6, z: 627.4, radius: 160,
    text: 'It has guarded the harbour mouth for six hundred years. A great chain once closed the harbour here. Families still climb up to wave to the ships.',
    link: `${VISIT}/the-round-tower/178983101/`,
    opening: 'The roof is open to everybody.',
  },
  {
    // Nickname from heated cannon balls, old battery, lanterns: https://www.visitportsmouth.co.uk/explore/millennium-promenade/hotwalls/
    // Studios: https://hotwallsstudios.co.uk/
    id: 'hot-walls', name: 'The Hot Walls', model: 'round-tower', kind: 'history', x: 5, z: 690, radius: 140,
    text: 'An old gun battery with brick arches. People say the name comes from the cannon balls that were heated here. Today artists work under the arches, and swimmers sunbathe below.',
    link: 'https://hotwallsstudios.co.uk/',
  },
  {
    // Built 1494, later powder and meat store, semaphore 1823, bust of Charles I:
    // https://www.visitportsmouth.co.uk/explore/millennium-promenade/square-tower/
    id: 'square-tower', name: 'Square Tower', model: 'square-tower', kind: 'fort', x: 76, z: 753.4, radius: 130,
    text: 'Built in 1494 for Henry VII. It has been a home for the governor, a gunpowder store and a meat store. Charles I looks out from the wall.',
    link: `${WALK}/square-tower/`,
  },
  {
    // Founded about 1212 as a hospital, Charles II married Catherine of Braganza here 1662, nave bombed 10 January 1941:
    // https://en.wikipedia.org/wiki/Domus_Dei and https://www.english-heritage.org.uk/visit/places/royal-garrison-church-portsmouth/
    id: 'garrison-church', name: 'Royal Garrison Church', model: 'garrison-church', kind: 'church', x: 261, z: 789.6, radius: 130,
    text: 'Charles II married Catherine of Braganza here in 1662. A bomb took the roof off the nave in 1941, and it has been open to the sky, and to gulls, ever since.',
    link: `${VISIT}/royal-garrison-church/4511301/`,
  },
  {
    // Sculptor F. Brook Hitch, Grand Parade: https://memorialsinportsmouth.co.uk/old-portsmouth/nelson.htm
    id: 'nelson-statue', name: 'Nelson’s Statue', model: 'garrison-church', kind: 'statue', x: 153.1, z: 796.9, radius: 70,
    text: 'Lord Nelson spent his last hours in England in the High Street nearby, before he left for Trafalgar in 1805. Please do not land on his head. Well, only briefly.',
    link: `${WALK}/saluting-platform/`,
  },
  {
    // Column lanterns, route and length: https://www.visitportsmouth.co.uk/explore/millennium-promenade/
    // Blue necklace of lights: https://www.visitportsmouth.co.uk/explore/millennium-promenade/hotwalls/
    id: 'millennium-promenade', name: 'Millennium Promenade', model: 'promenade', kind: 'seaside', x: 330, z: 960, radius: 130,
    text: 'Follow the lanterns from the dockyard to Southsea Castle, about 2.6 miles on the flat. At night they make a blue necklace around the harbour.',
    link: `${WALK}/`,
  },
  // ------------------------------------------------------------------ Southsea sea front
  {
    // Pier of 1861, present building opened 1 June 1961: https://en.wikipedia.org/wiki/Clarence_Pier
    id: 'clarence-pier', name: 'Clarence Pier', model: 'clarence-pier', kind: 'seaside', x: 480, z: 1150, radius: 230,
    text: 'Bright yellow and blue since 1961. Rides, arcades and a great many chips. A gull could be very happy here.',
    link: 'https://www.clarencepier.co.uk/',
  },
  {
    // Service since 1965, under ten minutes to Ryde, says it is the only year-round passenger hovercraft: https://en.wikipedia.org/wiki/Hovertravel
    id: 'hoverport', name: 'Hovercraft Terminal', model: 'hoverport', kind: 'travel', x: 531.3, z: 1210.7, radius: 200,
    text: 'The hovercraft has roared up this beach since 1965. It flies to Ryde on a cushion of air in less than ten minutes.',
    link: 'https://www.hovertravel.co.uk/',
  },
  {
    // Architect Sir Robert Lorimer, unveiled 15 October 1924, about 25,000 names: https://en.wikipedia.org/wiki/Portsmouth_Naval_Memorial
    id: 'naval-memorial', name: 'Portsmouth Naval Memorial', model: 'naval-memorial', kind: 'history', x: 840.5, z: 1515.5, radius: 220,
    text: 'Stone lions guard the names of almost 25,000 sailors of both World Wars who have no grave but the sea. The globe on top can be seen from far out.',
    link: `${WALK}/southsea-common-and-war-memorial/`,
  },
  {
    // Built 1544 for Henry VIII, lighthouse from the 1820s: https://en.wikipedia.org/wiki/Southsea_Castle
    id: 'southsea-castle', name: 'Southsea Castle', model: 'southsea-castle', kind: 'fort', x: 1341.6, z: 1990.6, radius: 230,
    text: 'Henry VIII built it in 1544. He stood here the next year and saw the Mary Rose go down. The little black and white lighthouse came later.',
    link: 'https://southseacastle.co.uk/',
  },
  {
    // Opened 1984, Overlord Embroidery, LCT 7074 outside since August 2020, last landing craft of her kind: https://en.wikipedia.org/wiki/The_D-Day_Story
    id: 'd-day-story', name: 'The D-Day Story', model: 'd-day-story', kind: 'museum', x: 1240, z: 1795, radius: 180,
    text: 'The museum of the Normandy landings, with an embroidery 83 metres long. LCT 7074 outside carried tanks to the beach in June 1944. She is the last of her kind in the UK.',
    link: 'https://theddaystory.com/',
  },
  {
    // https://www.bluereefaquarium.co.uk/portsmouth/
    id: 'blue-reef', name: 'Blue Reef Aquarium', model: 'blue-reef', kind: 'seaside', x: 1055.5, z: 1767.4, radius: 130,
    text: 'Sharks, rays and tropical fish, right on the sea front. All those fish, and a glass wall in front of every one of them. Cruel, really.',
    link: 'https://www.bluereefaquarium.co.uk/portsmouth/',
  },
  {
    // Leisure complex, pools replaced by a play area: https://en.wikipedia.org/wiki/Portsmouth_Pyramids_Centre and https://bhliveactive.org.uk/pyramids
    id: 'pyramids', name: 'Pyramids Centre', model: 'pyramids', kind: 'seaside', x: 1604.9, z: 1897.9, radius: 170,
    text: 'Glass pyramids beside the sea. They kept a wave pool warm for years. Now there are bands, a gym and a huge play area inside.',
    link: 'https://bhliveactive.org.uk/pyramids',
  },
  {
    // Opened 26 July 1879, rebuilt 1908, fire on 11 June 1974 during the filming of "Tommy": https://en.wikipedia.org/wiki/South_Parade_Pier
    id: 'south-parade-pier', name: 'South Parade Pier', model: 'south-parade-pier', kind: 'seaside', x: 2245, z: 1925, radius: 230,
    text: 'Southsea’s own seaside pier since 1879. It caught fire in 1974 while the film "Tommy" was being made here, and it came back smiling.',
    link: `${VISIT}/south-parade-pier/153921101/`,
  },
  {
    // Boating lake with swan pedalos, from 1886, swans in winter: https://www.visitportsmouth.co.uk/listing/canoe-lake/27646101/
    // and https://www.visitportsmouth.co.uk/things-to-do/attractions/along-the-seafront/
    id: 'canoe-lake', name: 'Canoe Lake', model: 'canoe-lake', kind: 'seaside', x: 2492, z: 1662, radius: 170,
    text: 'Children have paddled here since 1886. Most of the swans have pedals. The ones without pedals bite.',
    link: `${VISIT}/canoe-lake/27646101/`,
  },
  // ------------------------------------------------------------------ City
  {
    // Opened 9 August 1890, bombed 10 January 1941, reopened 8 June 1959; Pompey Chimes: https://en.wikipedia.org/wiki/Portsmouth_Guildhall
    // Lights of the front, many colours: https://lightsnled.com/new-lighting-system-to-dazzle-iconic-portsmouth-guildhall/
    id: 'guildhall', name: 'Portsmouth Guildhall', model: 'guildhall', kind: 'stage', x: 1028, z: -178, radius: 230,
    text: 'Opened in 1890, burned out in the Blitz, open again since 1959. Football fans borrowed the tune of its bells, the Pompey Chimes. After dark its front glows in slowly changing colours.',
    link: 'https://www.portsmouthguildhall.org.uk/',
  },
  {
    // Martin Jennings, 2014, first statue of Dickens in the UK:
    // https://en.wikipedia.org/wiki/List_of_public_art_in_Hampshire and https://memorialsinportsmouth.co.uk/city-centre/charles-dickens-statue.htm
    // The place is the pale stone in the LiDAR beside the steps. It agrees with the photograph on the page of the sculptor.
    id: 'dickens-statue', name: 'Charles Dickens', model: 'guildhall', kind: 'statue', x: 1055.8, z: -139.2, radius: 50,
    text: 'The great writer was born in Portsmouth in 1812. He had asked for no monuments. The city waited until 2014, then gave him a chair and a pile of books.',
    link: 'https://www.visitportsmouth.co.uk/blog/post/charles-dickens-and-portsmouth/',
  },
  {
    // Harry Teggin and David Taylor, opened 15 November 1976 by Earl Mountbatten: https://en.wikipedia.org/wiki/Portsmouth_Civic_Offices
    id: 'civic-offices', name: 'Civic Offices', model: 'civic-offices', kind: 'civic', x: 1130, z: -115, radius: 170,
    text: 'Dark glass on two sides of Guildhall Square, opened in 1976. The Guildhall admires its own reflection in the windows.',
    link: 'https://www.portsmouth.gov.uk/',
  },
  {
    // Dedicated 10 August 1882, first cathedral built in Portsmouth: https://en.wikipedia.org/wiki/Portsmouth_Catholic_Cathedral
    id: 'st-johns-cathedral', name: 'St John’s Cathedral', model: 'st-johns-cathedral', kind: 'church', x: 920.9, z: -479.1, radius: 150,
    text: 'The Catholic cathedral, in warm red brick, dedicated in 1882. Portsmouth is one of the few cities with two cathedrals.',
    link: 'https://www.stjohnscathedral.co.uk/',
  },
  {
    // Building of 1866, Grade II listed: https://en.wikipedia.org/wiki/Portsmouth_%26_Southsea_railway_station
    id: 'portsmouth-southsea-station', name: 'Portsmouth & Southsea Station', model: 'portsmouth-southsea-station', kind: 'travel', x: 1166.2, z: -262, radius: 150,
    text: 'A grand station from 1866 with a French roof. Some trains stop on the ground, the others go upstairs on the way to the harbour.',
    link: 'https://en.wikipedia.org/wiki/Portsmouth_%26_Southsea_railway_station',
  },
  {
    // Frank Matcham, opened 30 September 1907, Grade II*: https://en.wikipedia.org/wiki/Kings_Theatre,_Southsea
    id: 'kings-theatre', name: 'Kings Theatre', model: 'kings-theatre', kind: 'stage', x: 1862, z: 990, radius: 150,
    text: 'Frank Matcham’s theatre of 1907, with a proud little tower on the corner. The curtain still goes up on plays, music and pantomime.',
    link: 'https://www.kingsportsmouth.co.uk/',
  },
  {
    // Club founded 1898, first Football League match under floodlights February 1956, mock-Tudor entrance:
    // https://en.wikipedia.org/wiki/Fratton_Park
    id: 'fratton-park', name: 'Fratton Park', model: 'fratton-park', kind: 'sport', x: 3074, z: -66, radius: 260,
    text: 'Home of Pompey since 1899. The first league match under floodlights was played here in 1956. Listen for the Chimes on a Saturday.',
    link: 'https://www.portsmouthfc.co.uk/',
  },
  // ------------------------------------------------------------------ Outer places
  {
    // Built from 1862-67 for the Royal Marine Artillery, museum 1972-2017 in the officers' mess: https://en.wikipedia.org/wiki/Eastney_Barracks
    id: 'eastney-barracks', name: 'Eastney Barracks', model: 'eastney-barracks', kind: 'history', x: 3830, z: 1120, radius: 230,
    text: 'The Royal Marines lived here from 1867, in one of the longest barrack fronts in the country. The officers’ mess was their museum until 2017.',
    link: 'https://historicdockyard.co.uk/attractions/royal-marines-experience/',
  },
  {
    // Built 1867-78 as a last line of defence: https://en.wikipedia.org/wiki/Spitbank_Fort
    // Closed until further notice: https://www.visitportsmouth.co.uk/listing/spitbank-fort/94589101/
    id: 'spitbank-fort', name: 'Spitbank Fort', model: 'spitbank-fort', kind: 'fort', x: 640, z: 2840, radius: 260,
    text: 'A round fort in the sea, finished in 1878 in case the French came. They did not. It has been a hotel since then, with quite a moat.',
    link: `${VISIT}/spitbank-fort/94589101/`,
  },
  {
    // 61 m across, 1865-80: https://en.wikipedia.org/wiki/Horse_Sand_Fort
    id: 'horse-sand-fort', name: 'Horse Sand Fort', model: 'horse-sand-fort', kind: 'fort', x: 2537.6, z: 5087.2, radius: 420,
    text: 'One of the two big Solent forts, 61 metres across and armour-plated all round. No enemy ever came near it. The view is worth the flight.',
    link: 'https://en.wikipedia.org/wiki/Horse_Sand_Fort',
  },
  {
    // 61 m across, completed 1880, 1.4 miles from the Isle of Wight: https://en.wikipedia.org/wiki/No_Man%27s_Land_Fort
    id: 'no-mans-fort', name: 'No Man’s Land Fort', model: 'no-mans-fort', kind: 'fort', x: 974.8, z: 6293.4, radius: 420,
    text: 'The twin of Horse Sand Fort, finished in 1880 and closer to the Isle of Wight. It took fifteen years to build, and by then nobody wanted to invade.',
    link: 'https://en.wikipedia.org/wiki/No_Man%27s_Land_Fort',
  },
  {
    // Built 1860-68 on Portsdown Hill against an attack from the land side: https://en.wikipedia.org/wiki/Fort_Widley
    // Activity and riding centre: https://peterashleyactivitycentres.co.uk/
    id: 'fort-widley', name: 'Fort Widley', model: 'fort-widley', kind: 'fort', x: 2682, z: -6510, radius: 420,
    text: 'A brick fort on Portsdown Hill from the 1860s. Its guns pointed away from the sea, in case somebody came by land. Horses live here now.',
    link: 'https://peterashleyactivitycentres.co.uk/',
  },
  {
    // Opened 29 July 1988 by Princess Anne on reclaimed land: https://en.wikipedia.org/wiki/Port_Solent
    id: 'port-solent', name: 'Port Solent', model: 'port-solent', kind: 'seaside', x: 600, z: -5046, radius: 350,
    text: 'A marina village at the top of the harbour, opened in 1988. Rows of masts, a boardwalk, and plenty of outdoor tables.',
    link: 'https://portsolent.com/',
  },
  {
    // Opened 1976: https://en.wikipedia.org/wiki/Portsmouth_International_Port
    id: 'international-port', name: 'Portsmouth International Port', model: 'international-port', kind: 'travel', x: 1240, z: -1800, radius: 330,
    text: 'Big white ferries have left from here for France, Spain and the Channel Islands since 1976. The city itself owns the port.',
    link: 'https://portsmouth-port.co.uk/',
  },
  {
    // Opened 1 July 1885 as the change for the short-lived Southsea branch, three platforms, train depot beside the line,
    // Fratton Park about 500 m to the east: https://en.wikipedia.org/wiki/Fratton_railway_station
    id: 'fratton-station', name: 'Fratton Station', model: 'fratton-station', kind: 'travel', x: 2412, z: -72, radius: 150,
    text: 'Open since 1885, first as the change for a short-lived branch to Southsea. Trains sleep in the depot next door. Fratton Park is about 500 metres away.',
    link: 'https://www.nationalrail.co.uk/stations/fratton/',
  },
  // ------------------------------------------------------------------ Fratton, Cosham and the north of the city, added on 31 December 2026
  // The pages of English Heritage and Visit Portsmouth refuse automatic checks; these two links come from search results.
  {
    // Sir Arthur Blomfield, 1887-89, tower 167 ft, the secret gift of W. H. Smith (28,000 pounds), oldest church site on the island:
    // https://en.wikipedia.org/wiki/St_Mary%27s_Church,_Portsea
    id: 'st-marys-church', name: 'St Mary’s Church, Fratton', model: 'st-marys-church', kind: 'church', x: 2190, z: -850, radius: 230,
    text: 'A church the size of a cathedral, finished in 1889, with a 51-metre tower. Mr W. H. Smith paid for most of it, and asked them to keep his name a secret. Sorry, Mr Smith.',
    link: 'https://en.wikipedia.org/wiki/St_Mary%27s_Church,_Portsea',
  },
  {
    // Opened 12 September 1906, 4,500 pounds from Andrew Carnegie, architect A. E. Cogswell without a fee:
    // https://carnegielibrariesofbritain.com/?p=655 https://historicengland.org.uk/listing/the-list/list-entry/1402233
    id: 'carnegie-library', name: 'Carnegie Library', model: 'carnegie-library', kind: 'civic', x: 2095, z: -704, radius: 120,
    text: 'The steel king Andrew Carnegie gave the money, and the local architect A. E. Cogswell worked for nothing. Fratton has borrowed books here since 1906.',
    link: 'https://carnegielibrariesofbritain.com/?p=655',
  },
  {
    // Opened 1877, George Rake, wings like a star, closed 28 March 2013, now homes: https://en.wikipedia.org/wiki/HM_Prison_Kingston
    id: 'kingston-prison', name: 'The Old Portsmouth Gaol', model: 'kingston-prison', kind: 'history', x: 2945, z: -836, radius: 200,
    text: 'Kingston Prison opened in 1877, with its wings laid out like a star. The last prisoners left in 2013. These days people live here because they want to.',
    link: 'https://en.wikipedia.org/wiki/HM_Prison_Kingston',
  },
  {
    // Head office on land won from the harbour, Arup Associates, opened December 1976: https://en.wikipedia.org/wiki/IBM_North_Harbour
    id: 'lakeside', name: 'Lakeside North Harbour', model: 'lakeside', kind: 'civic', x: 1546, z: -5024, radius: 420,
    text: 'Glass offices round a lake, on ground that was harbour mud until the 1970s. A computer firm built them in 1976. The ducks and I took over the lake.',
    link: 'https://en.wikipedia.org/wiki/IBM_North_Harbour',
  },
  {
    // Built 1904-08 for the army, named after the queen of Edward VII, rebuilt and opened again in October 2009:
    // https://en.wikipedia.org/wiki/Queen_Alexandra_Hospital
    id: 'queen-alexandra-hospital', name: 'Queen Alexandra Hospital', model: 'queen-alexandra-hospital', kind: 'civic', x: 2571, z: -6052, radius: 420,
    text: 'The QA began in 1908 as a hospital for soldiers. The large new one opened in 2009. It sits on the side of the hill, so the wards have the best sea view in town.',
    link: 'https://en.wikipedia.org/wiki/Queen_Alexandra_Hospital',
  },
  {
    // Sir Ninian Comper, 1936-38: https://historicengland.org.uk/listing/the-list/list-entry/1333221 https://achurchnearyou.com/church/16749/about-us
    id: 'st-philips', name: 'St Philip’s Church, Cosham', model: 'st-philips', kind: 'church', x: 3594, z: -4797, radius: 170,
    text: 'Plain brick outside, white and gold inside. Sir Ninian Comper finished it in 1938, and it was the last church he built. People travel a long way to see it.',
    link: 'https://achurchnearyou.com/church/16749/about-us',
  },
  {
    // First recorded 1042, mostly 16th century, youth hostel until 2006, a trust since 2013: https://en.wikipedia.org/wiki/Wymering_Manor
    id: 'wymering-manor', name: 'Wymering Manor', model: 'wymering-manor', kind: 'history', x: 1988, z: -5586, radius: 130,
    text: 'The oldest house in the city, first written down in 1042. It has been a youth hostel, and it is said to be full of ghosts. None of them has ever thrown me a chip.',
    link: 'https://en.wikipedia.org/wiki/Wymering_Manor',
  },
  {
    // Opened 24 July 1935, city engineer Joseph Parkin, open again since May 2026: https://en.wikipedia.org/wiki/Hilsea_Lido
    id: 'hilsea-lido', name: 'Hilsea Lido', model: 'hilsea-lido', kind: 'sport', x: 2134, z: -4481, radius: 230,
    text: 'An open-air pool from 1935, with a high diving stage. After a long rest and a lot of repairs it opened again in 2026. I have not paid for a ticket yet.',
    link: 'https://en.wikipedia.org/wiki/Hilsea_Lido',
  },
  {
    // Pool of 50 m under the wave roof since 2009, older centre with the running track: https://en.wikipedia.org/wiki/Mountbatten_Centre
    id: 'mountbatten-centre', name: 'Mountbatten Centre', model: 'mountbatten-centre', kind: 'sport', x: 1706, z: -3187, radius: 260,
    text: 'A running track, and since 2009 a 50-metre pool under a roof like a wave. Next to it lies a huge silver tube. I land on it, and then I slide off.',
    link: 'https://en.wikipedia.org/wiki/Mountbatten_Centre',
  },
  {
    // About 1820, listed Grade II, on the old salt works: https://britishlistedbuildings.co.uk/101387100-great-salterns-house-and-attached-walls-baffins-ward
    id: 'great-salterns', name: 'Great Salterns Mansion', model: 'great-salterns', kind: 'history', x: 4533, z: -2147, radius: 170,
    text: 'A white house from about 1820, alone beside the harbour. People made salt from sea water here, and the Navy bought it. Now it is a pub beside a golf course.',
    link: 'https://www.visitportsmouth.co.uk/things-to-do/great-salterns-p276551',
  },
  {
    // Roman fort of the late 3rd century, Norman keep, Henry V in 1415, French prisoners of war: https://en.wikipedia.org/wiki/Portchester_Castle
    id: 'portchester-castle', name: 'Portchester Castle', model: 'portchester-castle', kind: 'fort', x: -589.3, z: -4667.2, radius: 330,
    text: 'The Romans built these walls about 1,700 years ago, and most of them still stand. The Normans put a keep in one corner. Henry V stayed here on his way to France in 1415.',
    link: 'https://www.english-heritage.org.uk/visit/places/portchester-castle/',
  },
  // ------------------------------------------------------------------ Hayling Island, added on 1 January 2027
  {
    // Four 4.5-inch guns, two emplacements left: https://www.liberationroute.com/pois/1631/sinah-heavy-anti-aircraft-battery
    // Six gunners of 219 Battery, 57th Heavy Anti-Aircraft Regiment, 17/18 April 1941: https://www.warmemorialsonline.org.uk/memorial/150699
    id: 'sinah-battery', name: 'Sinah Common Battery', model: 'sinah-battery', kind: 'history', x: 6926, z: 590, radius: 170,
    text: 'Four big guns stood here in the Second World War to defend Portsmouth. Two of their rings remain. A plaque remembers six gunners of 219 Battery, who died here in the night of 17 April 1941.',
    link: 'https://www.discoverhayling.co.uk/heritage-trail',
  },
  {
    // 60 by 18 m, broke its back when it was launched, three pieces: https://www.bsac.com/document/mulberry-70/2015-mulberry-70.pdf
    id: 'mulberry-caisson', name: 'Mulberry Caisson', model: 'mulberry-caisson', kind: 'history', x: 5809, z: -397, radius: 260,
    text: 'A concrete box as long as five buses, built in 1944 for a harbour that was towed to the D-Day beaches. This one broke before it could go. It has been in the water ever since, and gulls are very welcome.',
    link: 'https://en.wikipedia.org/wiki/Mulberry_harbour',
  },
  {
    // Protected since 4 February 1964: https://www.conservancy.co.uk/ . East Head belongs to the National Trust, Thorney Island lies to the north.
    id: 'chichester-harbour', name: 'Chichester Harbour', model: 'chichester-harbour', kind: 'seaside', x: 11965.7, z: 842, radius: 190,
    text: 'Sand, mud and sails, protected since 1964. Two black posts mark the landing at Black Point. Look across the water to the dunes of East Head, and north to Thorney Island. The mud is excellent, by the way.',
    link: 'https://www.conservancy.co.uk/',
  },
  {
    // Opened 1956: https://en.wikipedia.org/wiki/Langstone_Bridge . 29 spans: https://oldhampshiremapped.org.uk/hantsgaz/hantsgaz/s0003805.htm
    // Railway bridge, 1867 to 1963: https://en.wikipedia.org/wiki/Hayling_Island_branch_line
    id: 'langstone-bridge', name: 'Langstone Bridge', model: 'langstone-bridge', kind: 'travel', x: 9000, z: -4345, radius: 300,
    text: 'The only road to Hayling Island crosses the water on 29 short spans, and has done since 1956. At low tide look to the west: the concrete feet of the old railway bridge still stand in a long line.',
    link: 'https://en.wikipedia.org/wiki/Langstone_Bridge',
  },
];
