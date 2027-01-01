/**
 * Sources, credits, privacy and author. The texts must agree with DATA-LICENCES.md and city/README.md. The numbers are rounded
 * on purpose, so they stay true after a new build of the city; the exact ones are in city/manifest.json.
 */
import { h, link } from './dom';
import type { Panel } from './panels';

const OGL = () => link('Open Government Licence v3.0', 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/');

const CC_BY = () => link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/');

type Text = (Node | string)[];
const source = (name: string, href: string, licence: Node | string, ...text: Text) =>
  h('li', null, h('h4', null, link(name, href)), h('p', null, ...text), h('p', { class: 'licence' }, licence));

/** Credits for the sounds, as in public/audio/CREDITS.md. A new recording from somebody else gets its own `source(...)` line. */
const sounds = (): HTMLElement[] => [
  source('Sounds', './audio/CREDITS.md', 'Public domain',
    'Most sounds are made by the code of this game. The gull calls are recordings of real gulls: "', link('Gull 1', 'https://commons.wikimedia.org/wiki/File:Gull_1.ogg'),
    '" and "', link('Gull 2', 'https://commons.wikimedia.org/wiki/File:Gull_2.ogg'), '" by avphillips (PDSounds, public domain, through Wikimedia Commons), cut and cleaned.'),
];

export function sourcesPanel(): Panel {
  const body = h('div', { class: 'sources' },
    h('p', { class: 'lead' }, 'Fly Portsmouth is built on open data. Thank you to everybody who collects it, above all the OpenStreetMap mappers of Portsmouth and Hayling Island.'),

    h('h3', null, 'The city'),
    h('ul', null,
      source('© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright', link('Open Database License 1.0', 'https://opendatacommons.org/licenses/odbl/1-0/'),
        'About 29,400 building outlines, 881 km of streets, 474 bus stops, the railway, the parks and the coast, as mapped on 30 December 2026. Hayling Island, mapped on 1 January 2027, adds about 5,600 outlines and 344 km of streets and paths.'),
      source('Environment Agency LiDAR Composite 2022 and National LiDAR Programme 2020', 'https://environment.data.gov.uk/survey', OGL(),
        'Laser surveys from the air: the heights of the ground, roofs and trees, and the outlines of about 45,600 buildings that the map does not have.', h('br'), '© Environment Agency copyright and/or database right 2022. All rights reserved.'),
      source('Department for Transport, road traffic statistics 2025', 'https://roadtraffic.dft.gov.uk/', OGL(),
        'How many cars, vans, lorries, buses and bicycles there are, from 57 count points in the city and 17 around Hayling Island.'),
      h('li', null, h('h4', null, 'Boat timetables'), h('p', null, 'Published times of ',
        link('Gosport Ferry', 'https://gosportferry.co.uk/ferry-service/timetables/'), ', ', link('Wightlink', 'https://www.wightlink.co.uk/plan-your-journey/timetables'), ', ',
        link('Hayling Ferry', 'https://www.haylingferry.net/'), ', the hovercraft to Ryde (', link('National Express', 'https://timetables.nationalexpress.com/'),
        ') and the ferries to France, Spain and the Channel Islands (', link('Direct Ferries', 'https://www.directferries.com/'), '), read on 30 December 2026. The times in the game can be out of date.'), h('p', { class: 'licence' }, 'Facts only')),
      source('Train timetable', 'https://www.southwesternrailway.com/plan-my-journey/timetables', 'Facts only',
        'The published times of all trains between Portsmouth, Fareham and Havant from 13 December 2026 to 15 May 2027. Delays and changes are not shown.'),
      source('Bus timetables', 'https://bustimes.org', h('span', null, 'Contains public sector information licensed under the ', OGL()),
        'The numbers, end points and intervals of eight bus routes, read in December 2026 and January 2027. The game does not show where a real bus is now.')),

    h('h3', null, 'Hayling Island'),
    h('ul', null,
      source('Seal counts in the Solent, 2009 to 2019', 'https://doi.org/10.5061/dryad.5tb2rbp4v', link('CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'),
        'How many seals rest in the two harbours in each month. Counts by Marley, Castles, Woods, Hughes, Arnott and MacCallum (2022).'),
      source('Timetable of the small seafront railway', 'https://haylinglightrailway.wixsite.com/ehlr/times-n-fares', 'Facts only',
        'The days and the departures, read on 1 January 2027. The train in the game is our own design.'),
      source('Pub listings of CAMRA', 'https://camra.org.uk/pubs', 'Facts only', 'When seven pubs on the island serve food, read on 1 January 2027. The game does not show their names.'),
      source('Stories of the trails', 'https://www.discoverhayling.co.uk/heritage-trail', 'Facts only', 'Checked against public pages about the war and the old railway. The full list is in DATA-LICENCES.md beside the code.')),

    h('h3', null, 'Live values'),
    h('ul', null,
      source('Weather data by Open-Meteo.com', 'https://open-meteo.com/', CC_BY(),
        'The weather now and in the next hours, in Portsmouth and at three places on Hayling Island. Between them it changes little by little.'),
      source('ERA5 averages, for times without live weather', 'https://open-meteo.com/en/docs/historical-weather-api', CC_BY(),
        'The averaged weather is calculated from ERA5 hourly data, 2016 to 2025 (Copernicus Climate Change Service / ECMWF, CC BY 4.0), through the Open-Meteo archive. Contains modified Copernicus Climate Change Service information. Neither the European Commission nor ECMWF is responsible for any use of it.'),
      source('Environment Agency tide gauge at Portsmouth', 'https://environment.data.gov.uk/flood-monitoring/doc/reference', OGL(),
        'The sea level, for the city and the harbours of Hayling Island. This uses Environment Agency flood and river level data from the real-time data API (Beta).')),

    h('h3', null, 'Software, voices and stories'),
    h('ul', null,
      source('Three.js', 'https://threejs.org/', h('span', null, 'MIT License. ', link('Full licence texts', './third-party-licences.md')), 'Draws the 3D picture.'),
      h('li', null, h('h4', null, link('Fraunces', 'https://github.com/undercasetype/Fraunces'), ' and ', link('Plus Jakarta Sans', 'https://github.com/tokotype/PlusJakartaSans')),
        h('p', null, 'The two typefaces of the game, by the Fraunces Project Authors and the Plus Jakarta Sans Project Authors.'),
        h('p', { class: 'licence' }, 'SIL Open Font License 1.1: ', link('Fraunces', './fonts/OFL-Fraunces.txt'), ', ', link('Plus Jakarta Sans', './fonts/OFL-PlusJakartaSans.txt'))),
      source('Qwen3-TTS', 'https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign', 'Apache License 2.0',
        'Speaks the lines. All voices are synthetic, made from a written description, and copy no real person.'),
      ...sounds(),
      h('li', null, h('h4', null, 'Landmark stories'), h('p', null, 'Checked against the official pages that each postcard links to, and Wikipedia. Opened between 30 December 2026 and 1 January 2027.')),
      h('li', null, h('h4', null, 'Statues'), h('p', null, 'Charles Dickens is by ', link('Martin Jennings', 'https://martinjennings.com/projects/charlesdickens'), ' (2014), Nelson by F. Brook Hitch. The game shows simple models of both.'))),

    h('h3', null, 'What is real, and what is a guess'),
    h('ul', { class: 'plain-list' },
      h('li', null, 'Ground, roof heights, streets and tides are measured or mapped.'),
      h('li', null, 'The city has about 75,000 buildings. The outlines of about 45,600 of them, most in rows of terraced houses, are estimates from the laser survey.'),
      h('li', null, 'Building types, colours, windows and shop fronts follow rules and are estimates.'),
      h('li', null, 'Of about 26,000 trees, about 3,500 are mapped. The others come from the survey.'),
      h('li', null, 'The times of the traffic lights are invented.'),
      h('li', null, 'The ferries to Gosport, Hayling Island and the Isle of Wight and the hovercraft follow their published timetables. The large ferries follow one typical week. The trains follow their published timetable; many platforms and the number of cars are estimates. The buses follow eight real routes and their usual intervals. All other ships and boats suit the harbour, but are not real movements.'),
      h('li', null, 'On Hayling Island the number of seals, the food hours of the pubs and the days of the small railway are real. Which dolphin or windsurfer comes, and when, is invented. The dates of Race Week and the time and way of the Remembrance parade are real, and every boat and person in them is invented.'),
      h('li', null, 'Live values can be late or missing. Please do not use the game for navigation.')),

    h('h3', null, 'Not official'),
    h('p', null, 'This is a fun, non-commercial project. It is not made, approved or supported by any organisation, venue or authority that it shows or names. Landmarks appear because they are part of the city.'),

    h('h3', null, 'Privacy'),
    h('p', null, 'No account, no cookies, no tracking. Your browser asks Open-Meteo and the Environment Agency directly for the live values, so these two services see your IP address. The web host also receives your IP address, like every website. Settings, scores and postcards stay on your device.'),

    h('footer', { class: 'author' },
      h('p', null, 'Developer: Vamsi Karnam, 2026'),
      h('p', null, 'Contact: ', h('a', { href: 'mailto:saivamsi.karnam@gmail.com' }, 'saivamsi.karnam@gmail.com')),
      h('p', null, 'Open source, GPL-3.0. ', link('github.com/vamsi-karnam/fly-portsmouth', 'https://github.com/vamsi-karnam/fly-portsmouth'))));
  return { title: 'Sources', className: 'panel-sources', body };
}
