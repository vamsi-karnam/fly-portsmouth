/** Fixed sources of sound in the city. The landmarks stand at the same places in src/landmarks. */
export const GUILDHALL = { x: 1025, y: 48, z: -178 } as const;
export const CLARENCE_PIER = { x: 504, y: 6, z: 1165 } as const;

/** Churches with a ring of bells, about the height of the bell chamber. */
export const CHURCHES = [
  { name: "St Thomas's Cathedral", x: 229, y: 26, z: 627 },
  { name: "St Mary's, Fratton", x: 2090, y: 38, z: -735 },
  { name: "St Jude's, Southsea", x: 1345, y: 30, z: 1040 },
  { name: "St Colman's, Cosham", x: 3125, y: 24, z: -5650 },
] as const;

/** Ships wait and pass here: the swept channel south of the harbour mouth, and the ferry port in the north. */
export const SHIPS = [
  { x: 900, y: 12, z: 3300 },
  { x: -300, y: 12, z: 1500 },
  { x: 900, y: 16, z: -1860 },
  { x: 2600, y: 12, z: 4400 },
] as const;
