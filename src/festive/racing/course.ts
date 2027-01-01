/**
 * The course: a start line across the wind, a mark to windward, a mark to leeward, two laps, and a finish line on the other
 * side of the committee boat. All marks stay on the left. It is laid again for each race, because the wind turns.
 */

/** The committee boat lies here at anchor. From this place there is deep water for the whole course in every wind: at least 330 m to windward and 310 m to leeward (measured on the ground of the map). */
export const COMMITTEE = { x: 12_250, z: 390 } as const;
/** Half the width of the course, metres. */
export const WIDE = 115;
/** Length of the start line and place of the finish line, metres from the committee boat. */
export const LINE = [-110, -9] as const, FINISH = [9, 62] as const;
/** Metres to leeward of the line where the fleets wait. */
export const PEN = [-55, -300] as const;

export interface Mark { u: number; v: number; x: number; z: number }

export class Course {
  /** Unit vectors: u points into the wind, v to the right of it. */
  private readonly ux: number;
  private readonly uz: number;
  readonly windward: Mark;
  readonly leeward: Mark;
  /** The far ends of the start line and of the finish line. */
  readonly pin: Mark;
  readonly flag: Mark;

  /** "from" is where the wind comes from, radians clockwise from north. In light air the course is shorter. */
  constructor(readonly from: number, wind: number) {
    this.ux = Math.sin(from);
    this.uz = -Math.cos(from);
    this.windward = this.mark(Math.min(305, 150 + wind * 32), -25);
    this.leeward = this.mark(48, -25);
    this.pin = this.mark(0, LINE[0] - 4);
    this.flag = this.mark(0, FINISH[1] + 3);
  }

  private mark(u: number, v: number): Mark {
    return { u, v, x: this.x(u, v), z: this.z(u, v) };
  }
  get marks(): readonly Mark[] {
    return [this.windward, this.leeward, this.pin, this.flag];
  }

  x(u: number, v: number): number {
    return COMMITTEE.x + this.ux * u - this.uz * v;
  }
  z(u: number, v: number): number {
    return COMMITTEE.z + this.uz * u + this.ux * v;
  }
  /** Metres to windward of the line. */
  u(x: number, z: number): number {
    return (x - COMMITTEE.x) * this.ux + (z - COMMITTEE.z) * this.uz;
  }
  /** Metres to the right of the committee boat, for somebody who looks into the wind. */
  v(x: number, z: number): number {
    return (z - COMMITTEE.z) * this.ux - (x - COMMITTEE.x) * this.uz;
  }
}
