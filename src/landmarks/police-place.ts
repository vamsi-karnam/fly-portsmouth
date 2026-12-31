/**
 * Where the police station stands: 259 Highland Road, Eastney (OpenStreetMap way 71502013), the old Southsea police station.
 * The model, the ring for the landing and the scene at the end of "The lost passport" all use this one place, so a move is one
 * change here. x and z are the middle of its front door on the wall, "yaw" is the way out of the door (0 = north, clockwise).
 */
export const STATION = { x: 3435.4, z: 1015.42, yaw: 3.2185, ground: 8.03 } as const;

/** Depth of the stone porch before the wall, metres. */
export const DEEP = 1.45;
/** Brick planters beside the step: distance from the middle, size and height, metres. */
export const PLANTER = { x: 2.1, wide: 2, deep: 0.95, high: 0.78 } as const;

/** A point before the door: "right" for somebody who comes out, and "out" from the wall, metres. */
export const beforeDoor = (right: number, out: number): { x: number; z: number } => ({
  x: STATION.x + Math.cos(STATION.yaw) * right + Math.sin(STATION.yaw) * out,
  z: STATION.z + Math.sin(STATION.yaw) * right - Math.cos(STATION.yaw) * out,
});
