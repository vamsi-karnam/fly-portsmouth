/** Conversion between the game frame and latitude/longitude (WGS84), good to about 10 m in Portsmouth. For display only. */
export const ORIGIN = { easting: 463000, northing: 100000 } as const;

/** Top platform of the Spinnaker Tower, where the game starts. It must match the tower model: see tests/start.test.ts. */
export const SPAWN = { x: -69.35, y: 170.5, z: 64.43 } as const;

// Linear fit around the origin, made with pyproj (EPSG:27700 to EPSG:4326).
export const FIT = {
  lat0: 50.7961355, lon0: -1.1074738,
  latPerX: -1.0940938e-7, latPerZ: -8.9914255e-6,
  lonPerX: 1.4189648e-5, lonPerZ: -1.7266205e-7,
};

export function toLatLon(x: number, z: number): { lat: number; lon: number } {
  return { lat: FIT.lat0 + FIT.latPerX * x + FIT.latPerZ * z, lon: FIT.lon0 + FIT.lonPerX * x + FIT.lonPerZ * z };
}

/**
 * Benches, bins and other things of the street that the map puts on lower ground than this belong to a deck above it: Harbour Station,
 * South Parade Pier. The ground there is sea bed or beach, so they are left out. Metres.
 */
export const LOWEST_STREET = 2;
