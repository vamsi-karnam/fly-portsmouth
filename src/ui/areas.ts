/**
 * Names of the districts, for the name that fades in during the flight and for the map. OpenStreetMap has no district points
 * here, so these centres are set by hand from the streets of each district. The nearest point wins: a guide, not a border.
 */
export interface Area {
  name: string;
  /** 1 = shown on the whole map, 2 = shown when the map is closer. */
  rank: 1 | 2;
  /** x, z pairs. The first one carries the label on the map. */
  at: readonly (readonly [number, number])[];
}

export const AREAS: readonly Area[] = [
  { name: 'Old Portsmouth', rank: 1, at: [[240, 700], [0, 660], [330, 520]] },
  { name: 'Gunwharf Quays', rank: 2, at: [[90, 130]] },
  { name: 'Portsea', rank: 1, at: [[420, -330], [330, -120]] },
  { name: 'Historic Dockyard', rank: 2, at: [[-90, -520], [20, -340]] },
  { name: 'Naval Base', rank: 1, at: [[150, -1150], [-300, -1000], [550, -900], [400, -1500]] },
  { name: 'City Centre', rank: 2, at: [[1060, -200], [1250, -420]] },
  { name: 'Landport', rank: 2, at: [[1420, -760], [1100, -800]] },
  { name: 'Somerstown', rank: 2, at: [[1480, 220]] },
  { name: 'Buckland', rank: 2, at: [[1850, -1330]] },
  { name: 'Fratton', rank: 1, at: [[2250, -420], [2050, -750]] },
  { name: 'Southsea', rank: 1, at: [[1750, 1050], [1000, 850], [1250, 1150], [2300, 1150], [800, 620], [2350, 650]] },
  { name: 'Southsea Common', rank: 2, at: [[950, 1420], [1300, 1720], [620, 1200]] },
  { name: 'Eastney', rank: 1, at: [[3650, 850], [4250, 870], [3150, 1150]] },
  { name: 'Eastney Point', rank: 2, at: [[5000, 560]] },
  { name: 'Milton', rank: 1, at: [[3500, -150], [3950, 150], [3200, 250]] },
  { name: 'Baffins', rank: 2, at: [[3500, -1180], [3950, -1100]] },
  { name: 'Copnor', rank: 1, at: [[2950, -1900], [2750, -1350]] },
  { name: 'Great Salterns', rank: 2, at: [[4250, -2150]] },
  { name: 'North End', rank: 1, at: [[2050, -2450], [2200, -2900]] },
  { name: 'Stamshaw', rank: 2, at: [[1500, -2450]] },
  { name: 'International Port', rank: 2, at: [[1180, -1780]] },
  { name: 'Whale Island', rank: 2, at: [[520, -2000]] },
  { name: 'Tipner', rank: 2, at: [[1080, -3150]] },
  { name: 'Horsea Island', rank: 2, at: [[600, -4200]] },
  { name: 'Hilsea', rank: 1, at: [[2550, -3650], [2150, -3800]] },
  { name: 'Anchorage Park', rank: 2, at: [[4100, -3350]] },
  { name: 'Highbury', rank: 2, at: [[3350, -4600]] },
  { name: 'Cosham', rank: 1, at: [[2850, -5250], [2600, -5600]] },
  { name: 'Wymering', rank: 2, at: [[1950, -5700]] },
  { name: 'Paulsgrove', rank: 1, at: [[850, -5950]] },
  { name: 'Port Solent', rank: 2, at: [[600, -5080]] },
  { name: 'Drayton', rank: 2, at: [[4450, -5550]] },
  { name: 'Farlington', rank: 1, at: [[5350, -5500]] },
  { name: 'Portsdown Hill', rank: 1, at: [[2700, -6550], [3700, -6500], [1500, -6600]] },
  { name: 'Gosport', rank: 1, at: [[-1300, 150], [-1100, 900], [-2200, 0]] },
  { name: 'Portchester', rank: 1, at: [[-1300, -5300]] },

  // Hayling Island and the villages round the two harbours.
  { name: 'Hayling Island', rank: 1, at: [[9250, -700]] },
  { name: 'Ferry Point', rank: 2, at: [[5900, 20]] },
  { name: 'Sinah Common', rank: 2, at: [[6700, 640], [7350, 800]] },
  { name: 'West Town', rank: 2, at: [[8150, 620], [7650, 350], [7954, 232]] },
  { name: 'Beachlands', rank: 2, at: [[8560, 1130]] },
  { name: 'Gable Head', rank: 2, at: [[9300, 180]] },
  { name: 'Mengham', rank: 2, at: [[9750, 740]] },
  { name: 'Selsmore', rank: 2, at: [[10450, 860]] },
  { name: 'Eastoke', rank: 2, at: [[10750, 1480]] },
  { name: 'Sandy Point', rank: 2, at: [[12000, 1400]] },
  { name: 'Black Point', rank: 2, at: [[11990, 600]] },
  { name: 'Fleet', rank: 2, at: [[9420, -1480]] },
  { name: 'Stoke', rank: 2, at: [[9340, -2150], [8750, -2300]] },
  { name: 'North Hayling', rank: 2, at: [[10080, -2850]] },
  { name: 'Northney', rank: 2, at: [[10150, -3560], [9600, -3900]] },
  { name: 'Langstone', rank: 2, at: [[8900, -4960]] },
  { name: 'Havant', rank: 1, at: [[8750, -6250], [7600, -5900], [8900, -5650]] },
  { name: 'Warblington', rank: 2, at: [[10250, -5450]] },
  { name: 'Emsworth', rank: 1, at: [[11950, -5750]] },
  { name: 'Thorney Island', rank: 1, at: [[12950, -2700]] },
];

/** Names on the water. */
export const WATERS: readonly { name: string; at: readonly [number, number] }[] = [
  { name: 'Portsmouth Harbour', at: [-1500, -2900] },
  { name: 'The Solent', at: [1500, 3500] },
  { name: 'Langstone Harbour', at: [5600, -2200] },
  { name: 'Chichester Harbour', at: [11600, -2050] },
  { name: 'Hayling Bay', at: [8400, 2500] },
];

/** South of the island the sea is Hayling Bay. Its shore runs from the harbour mouth to Sandy Point, a little further south for each metre. */
const southOfHayling = (x: number, z: number): boolean => z > 620 + Math.max(0, x - 7000) * 0.27;
/** The road bridge at Langstone divides the two harbours. */
const LANGSTONE_BRIDGE = 9030;

/** District or water below the bird. `water` is true when the bird is well away from the shore. */
export function areaAt(x: number, z: number, water: boolean): string {
  if (water) {
    if (x < 5200) return z > 620 ? 'The Solent' : x > 3900 ? 'Langstone Harbour' : 'Portsmouth Harbour';
    return southOfHayling(x, z) ? 'Hayling Bay' : x > LANGSTONE_BRIDGE ? 'Chichester Harbour' : 'Langstone Harbour';
  }
  let best = '';
  let least = Infinity;
  for (const area of AREAS) {
    for (const [ax, az] of area.at) {
      const d = (ax - x) ** 2 + (az - z) ** 2;
      if (d < least) {
        least = d;
        best = area.name;
      }
    }
  }
  return best;
}
