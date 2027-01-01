/**
 * The streets of one area with everybody on them: traffic, parked cars, people and the places where they stay. Portsmouth
 * and Hayling Island are two towns, because each has road data of its own. Both follow the same rules and the same clock.
 */
import type { CityStore } from '../core/city';
import type { RoadTopology } from '../world/build/markings';
import type { Signals } from '../world/render/signals';
import type { Conditions } from './sim/demand';
import { CityFooting, type Floor } from './sim/footing';
import { Network } from './sim/network';
import { Parking, type Yards } from './sim/parking';
import type { Part } from './sim/part';
import { People } from './sim/people';
import { Spots } from './sim/spots';
import { Traffic, type Viewer } from './sim/traffic';
import { Walkways } from './sim/walkways';

/** What a town needs from the world. */
export interface Site {
  city: CityStore;
  topology: RoadTopology;
  floor: Floor;
  yards: readonly Yards[];
  groundType(x: number, z: number): number;
  tide(): number;
  signals: Signals;
  /** The number of its first control in "signals". */
  firstSignal: number;
  seed: number;
}

export class Town {
  net!: Network;
  traffic!: Traffic;
  parking!: Parking;
  footing!: CityFooting;
  people!: People;
  /** Its streets have as many vehicles and people as they need now. */
  filled = false;

  private constructor(readonly part: Part) {}

  /** Makes all of it in small steps. */
  static *make(part: Part, site: Site): Generator<void, Town> {
    const town = new Town(part), { floor, signals, firstSignal } = site, { roads, places, ground } = site.city;
    const heights = { height: (x: number, z: number) => floor.groundHeight(x, z), road: (edge: number, at: number) => floor.roadHeight(edge, at) };
    const net = (town.net = new Network(roads, site.topology, places, heights, part.beyond));
    yield* net.prepare();
    const traffic = (town.traffic = new Traffic(net, site.seed, part));
    yield* traffic.prepare();
    traffic.signals.onChange = (control, light, figure) => signals.set(firstSignal + control, light, figure);
    traffic.signals.announce();
    yield;
    const parking = (town.parking = new Parking(net, heights, part));
    yield* parking.prepare(ground);
    parking.yards = site.yards;
    const footing = (town.footing = new CityFooting(roads, floor));
    const ways = new Walkways(net, places, part.seaside);
    yield* ways.prepare();
    ways.use({ walls: footing.walls, height: (e, at, x, z) => footing.height(e, at, x, z, 1e3), dry: (x, z) => !floor.isWater(x, z) });
    const spots = new Spots(ways, places, { height: heights.height, type: site.groundType, free: (x, z, room) => footing.free(x, z, room), tide: site.tide });
    yield* spots.prepare(ground);
    const people = (town.people = new People(ways, spots, traffic, footing, site.seed, part));
    traffic.walkers = people.onRoad;
    return town;
  }

  /** Everybody leaves. The streets are filled again at the next place. */
  clear(): void {
    this.traffic.clear();
    this.people.clear();
    this.filled = false;
  }

  /** Fills the streets at once, "each" in a frame: first the vehicles, then the people. "vehicles" and "people" are the largest numbers. */
  fill(far: Viewer, near: Viewer, radius: number, reach: number, vehicles: number, people: number, c: Conditions, dt: number, each: number): void {
    this.filled ||= this.traffic.populate(far, radius, vehicles, c, dt, each) && this.people.populate(near, reach, people, c, dt, each);
  }

  step(far: Viewer, near: Viewer, radius: number, reach: number, vehicles: number, people: number, c: Conditions, dt: number): void {
    this.traffic.populate(far, radius, vehicles, c, dt);
    this.people.populate(near, reach, people, c, dt);
    this.traffic.step(dt);
    this.people.step(dt);
    this.people.chat(dt);
  }
}
