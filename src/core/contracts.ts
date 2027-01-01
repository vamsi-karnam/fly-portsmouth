/**
 * Shared contracts between the game systems.
 *
 * World frame (metres): x = east, y = up (above Ordnance Datum), z = south.
 *   x = British National Grid easting - 463000
 *   z = -(northing - 100000)
 * Yaw 0 looks north (-z). Positive yaw turns clockwise when seen from above (towards east).
 */
import type { Camera, Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Areas } from './areas';
import type { CityStore } from './city';
import type { EventBus } from './events';
import type { Quality } from './quality';
import type { GameOptions } from './options';

// ---------------------------------------------------------------- systems

/** Every part of the game is a system. The game loop calls the systems in a fixed order. */
export interface GameSystem {
  readonly name: string;
  init?(ctx: GameContext): Promise<void> | void;
  /** dt is in seconds, clamped to 0.1. It is 0 while the game is paused. */
  update?(dt: number, ctx: GameContext): void;
}

export interface GameContext {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** The files of Portsmouth. */
  readonly city: CityStore;
  /** Hayling Island, which comes later with files of its own. */
  readonly areas: Areas;
  readonly events: EventBus;
  readonly quality: Quality;
  readonly options: GameOptions;
  /** Seconds of unpaused play. */
  time: number;
  paused: boolean;
  env: EnvironmentState;
  world: WorldQuery;
  player: PlayerApi;
  life: LifeApi;
  audio: AudioApi;
}

// ---------------------------------------------------------------- environment (src/env)

export type WeatherKind = 'clear' | 'cloudy' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'thunder';

export interface EnvironmentState {
  /** Current instant in Portsmouth, as a JavaScript Date (absolute time). */
  now: Date;
  /** Local clock hours in Europe/London, 0 to 24. */
  hours: number;
  /** 0 = Sunday. Local day in Portsmouth. */
  weekday: number;
  /** Unit vector from the ground towards the sun. */
  sunDir: Vector3;
  /** Sun elevation in degrees. Negative is below the horizon. */
  sunElevation: number;
  moonDir: Vector3;
  /** Lit fraction of the moon, 0 to 1. */
  moonPhase: number;
  /** 0 = full night, 1 = full day. Smooth through twilight. */
  daylight: number;
  /** 0 = lamps off, 1 = street lamps and windows fully on. */
  lamps: number;
  weather: WeatherKind;
  temperatureC: number;
  /** 0 to 1. */
  cloudCover: number;
  /** Rain rate in mm/h. */
  rain: number;
  snow: number;
  visibilityM: number;
  /** 0 = dry ground, 1 = soaked. Follows the rain slowly. */
  wetness: number;
  /** Air movement in m/s, world frame (the direction the air moves TO). */
  wind: Vector3;
  gust: number;
  /** 0 to 1: brightness of a lightning flash now. The sky writes it, the thunder follows it. Not set = no flashes to follow. */
  flash?: number;
  /** Sea level in metres above Ordnance Datum. */
  tide: number;
  /** m/h, positive when the tide rises. */
  tideRate: number;
  /** Tells the player where the values come from. */
  source: { weather: 'live' | 'cached' | 'typical' | 'override'; tide: 'live' | 'cached' | 'typical' | 'override' };
  clock: ClockApi;
}

/** The clock button on the screen uses this. Time flows smoothly and never jumps, except for a visit behind the curtain of src/ui/events.ts. */
export interface ClockApi {
  /** True when the game shows the real time in Portsmouth. */
  readonly live: boolean;
  /** True while the world runs fast towards the chosen time. */
  readonly warping: boolean;
  /** Runs the world forward to this local time (0 to 24 h). Takes about 6 seconds. The date stays today, also for an earlier hour. */
  fastForwardTo(hours: number): void;
  /** Runs the world back to the real time. */
  goLive(): void;
  /** True while the clock is at an event of another day. */
  readonly visiting: boolean;
  /**
   * Goes to another moment at once, on a dry evening, for an event that the player wants to see. The clock stands still there
   * while the game does. The two runs above end the visit too.
   */
  visit(ms: number): void;
  /** Goes back from there at once, to the time that the clock showed before. */
  leave(): void;
}

// ---------------------------------------------------------------- world (src/world)

export type SurfaceKind = 'ground' | 'roof' | 'water' | 'vehicle' | 'prop' | 'boat';

export interface SurfaceHit {
  y: number;
  kind: SurfaceKind;
  /** Set for moving surfaces such as car roofs. */
  carrier?: Carrier;
  /** Human-readable name when the surface is a known landmark or building. */
  label?: string;
  /** Height of the low wall along the edge of a flat roof. It is drawn only and stops nobody. */
  wall?: number;
  /** How far a railway line painted on the ground or on a bridge lifts y. */
  line?: number;
}

export interface WorldQuery {
  /** True when the ground and the first buildings are ready to be seen. */
  ready: boolean;
  /** Terrain height, on land and on the sea bed. */
  groundHeight(x: number, z: number): number;
  isWater(x: number, z: number): boolean;
  /** The highest solid or water surface at or below maxY at this position. Static world only. */
  surface(x: number, z: number, maxY?: number): SurfaceHit;
  /**
   * Pushes a sphere out of buildings and the ground. Writes the corrected centre into pos and the
   * surface normal into outNormal. Returns true when there was contact.
   */
  collide(pos: Vector3, radius: number, outNormal: Vector3): boolean;
  /** Signed distance to the edge of the game, metres: positive inside, negative outside. It is the council boundary, and the Solent out to the three forts. */
  boundaryDistance(x: number, z: number): number;
  /** Ground class at a position, see GROUND in city.ts. */
  groundType(x: number, z: number): number;
  /** Light of the street lamps at a point in the air, 0 to about 1. Multiply it with env.lamps. */
  lampLight?(x: number, y: number, z: number): number;
  /** The nearest top of a street lamp within `reach` metres of a point and not above maxY. Writes it to `out`. */
  nearestPerch?(x: number, z: number, reach: number, maxY: number, out: Vector3): boolean;
  /** True when the crown of a tree stands between two points. */
  treeBetween?(a: readonly [number, number, number], b: readonly [number, number, number]): boolean;
}

/** Anything that adds perchable or solid surfaces that move (vehicles, boats, landmarks with moving parts). */
export interface SurfaceProvider {
  /** The highest surface of this provider at or below maxY, or null. */
  surfaceAt(x: number, z: number, maxY: number): SurfaceHit | null;
  /**
   * Walls of large moving things: hulls and cabins of boats, buses, lorries and vans. The same rules as
   * WorldQuery.collide(): moves the position out of the solid, writes the normal and returns true on contact.
   */
  collide?(position: Vector3, radius: number, outNormal: Vector3): boolean;
  /** True when a vehicle of any height stands in the way of somebody on foot at the height y, with some room around it. */
  touches?(x: number, z: number, y: number, room: number): boolean;
}

// ---------------------------------------------------------------- player (src/bird)

export type PlayerMode = 'perched' | 'flying' | 'swooping' | 'returning' | 'riding' | 'floating';
export type ViewMode = 'third' | 'first';

/** A moving object that the bird can stand on. */
export interface Carrier {
  readonly id: number;
  readonly kind: 'car' | 'van' | 'bus' | 'lorry' | 'boat' | 'ferry';
  /** Writes the position and heading (yaw, radians) of the middle of the roof. Returns false when it is gone. */
  roof(outPos: Vector3): { yaw: number; speed: number } | false;
  /** Half size of the roof: x = half width, z = half length. */
  readonly half: { x: number; z: number };
}

export interface SnatchTarget {
  readonly id: number;
  /** A "thing" is not eaten: whoever put it there decides what happens after grab(). */
  readonly kind: 'food' | 'fish' | 'thing';
  /** Name for the screen, for example "chips" or "mackerel". */
  readonly label: string;
  /** Position now. Returns false when the target is gone. */
  position(out: Vector3): boolean;
  /** Called at the moment of contact. Returns false when the snatch missed. */
  grab(): boolean;
  /** Small mesh to hold in the beak. May be null. */
  carryMesh(): Object3D | null;
}

/**
 * A short scene: for some seconds another part of the game leads the gull and the camera, and the keys do nothing. The
 * scene writes position, yaw and pitch of the player in move(), and the camera in view(), after the bird has set its own.
 */
export interface SceneLead {
  /** What the body of the gull does. "height" is the free air below it, metres. */
  readonly body: { air: boolean; power: number; flare: number; walk: number; height: number; gazeYaw: number; gazePitch: number };
  /** A short movement that starts now. The bird sets it back to null. */
  act: 'snap' | 'eat' | 'call' | 'squawk' | null;
  move(dt: number): void;
  view(camera: PerspectiveCamera, real: number): void;
}

export interface PlayerApi {
  readonly position: Vector3;
  readonly velocity: Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  mode: PlayerMode;
  view: ViewMode;
  /** Horizontal speed, m/s. */
  speed: number;
  /** Height above the surface below, metres. */
  clearance: number;
  /** Speed through the air along the flight path, m/s. Good for the wind sound. */
  airspeed: number;
  /** 1 = the view goes up to the sky a little, for a show up there. 0 = the usual view. */
  gaze?: number;
  /** The ring that shows where the gull will land is in the picture. */
  readonly aims?: boolean;
  /** Vertical movement of the air around the bird, m/s: sea wall and building updraughts, thermals. */
  lift: number;
  /** How hard the wings work now: 0 = gliding or perched, 1 = full flapping. */
  wingbeat: number;
  /** The target under the crosshair, or null. */
  target: SnatchTarget | null;
  carrier: Carrier | null;
  /** Set it to start a scene. With null the player has the gull again, where it stands. */
  scene: SceneLead | null;
  /** A thing in the beak that is not food. It stays there until somebody sets null. */
  load: Object3D | null;
  /** False: the gull looks for no food now. */
  hungry: boolean;
  /** One more target, next to the food of the city. */
  lure: SnatchTarget | null;
  /** The tip of the bill. */
  bill(out: Vector3): Vector3;
  /** A gull that sits, or flies, lands at a place near by. Returns false when it cannot. */
  hop(x: number, z: number): boolean;
  /** Makes a perched bird take off, for example when a person shoos it. */
  launch(reason: 'input' | 'shooed' | 'shaken'): void;
  /** Moves the bird at once. Used by the map, the challenges and the tests. */
  teleport(x: number, y: number, z: number, yaw?: number): void;
  /** Adds a push in m/s (gusts, near misses, boundary). */
  impulse(v: Vector3): void;
}

// ---------------------------------------------------------------- city life (src/life)

export interface LifeApi {
  /** Snatch targets near a position. The array is reused between calls. */
  targets(x: number, z: number, radius: number): readonly SnatchTarget[];
  readonly surfaces: SurfaceProvider;
  /** Numbers for the debug panel and the audio mix. */
  stats: { people: number; vehicles: number; boats: number };
  /** 0 to 1: how busy the street is near the player. Drives the crowd and traffic sound beds. */
  bustle: number;
  /** 0 to 5: the "Most Wanted Gull" level. */
  wanted: number;
  /** People at this place fade out, for a short scene. */
  makeRoom?(x: number, z: number, radius: number): void;
  /** Moving vehicles near the player: for the engine sounds, and the bird gets out of their way. The array may be the live list of the traffic. */
  readonly vehicles?: readonly SoundSource[];
  /** Trains near the player, each at its nearest point. src/rail fills it. */
  trains?: readonly SoundSource[];
  /** Seals, dolphins, shore birds and windsurfers of Hayling Island that the player can see now, the nearest of each kind. Renewed twice a second. */
  readonly sights?: readonly { readonly kind: string; readonly x: number; readonly z: number; readonly distance: number }[] | undefined;
  /** The ride on a windsurf board that goes on now. */
  readonly boardRide?: { readonly seconds: number } | null | undefined;
  /** Moving boats near the player: kind "ferry", "bigferry", "hovercraft", "fishing", "patrol", "yacht" or "ship". */
  readonly boats?: readonly SoundSource[];
}

/** What the sound and the bird need to know about a moving vehicle or boat. The vehicles in src/life fit this as they are. */
export interface SoundSource {
  readonly id: number;
  /** The kinds in src/life/sim/kinds.ts, or a kind of boat. */
  readonly kind: string;
  /** The middle of the body on the road or on the water line. The yaw is 0 to the north, clockwise. */
  readonly pose: { readonly x: number; readonly y: number; readonly z: number; readonly yaw?: number };
  /** Speed, m/s, and acceleration, m/s2. */
  readonly v: number;
  readonly a?: number;
  /** Size, metres. Without it (and without a yaw) the bird takes no notice of the source. */
  readonly info?: { readonly length: number; readonly width: number; readonly height?: number; readonly trailer?: { readonly length: number } };
  /** The middle of the trailer of an articulated lorry. */
  readonly tail?: { readonly x: number; readonly y: number; readonly z: number; readonly yaw?: number };
  /** 0 to 1: how far it has faded in. */
  readonly shown?: number;
}

// ---------------------------------------------------------------- audio (src/audio)

/** Groups of spoken lines. The text and the takes are in src/audio/lines.ts. */
export type LineGroup =
  | 'shoo' | 'snatched' | 'startled' | 'driver' | 'splat' | 'chat' | 'fisher' | 'tourist' | 'wanted' | 'praise';

export type SoundId =
  | 'gull-cry' | 'gull-squawk' | 'flap' | 'splat' | 'gulp' | 'splash' | 'horn-car' | 'horn-van' | 'horn-bus'
  | 'horn-ship' | 'bike-bell' | 'crossing-beep' | 'postcard' | 'challenge-start' | 'challenge-win' | 'thunder' | 'shutter'
  | 'gull-mew' | 'gull-alarm' | 'horn-lorry' | 'horn-ferry' | 'bus-doors' | 'crunch' | 'challenge-end' | 'clock-swish' | 'dog-bark'
  | 'firework-lift' | 'firework-burst' | 'firework-boom' | 'firework-crackle';

export interface AudioApi {
  play(id: SoundId, at?: Vector3, gain?: number): void;
  /** Ends the sounds of the fireworks, also those that are still on their way to the gull. */
  hushFireworks(): void;
  /**
   * Speaks a random line of the group from a position. The voice can be heard only within a few
   * metres. Returns the text (for the speech bubble), or null when the speaker is out of range.
   * The voice follows `at` while it speaks: keep the vector up to date when the speaker moves.
   */
  say(group: LineGroup, at: Vector3, voice: number): string | null;
  muted: boolean;
  volume: number;
  /** Must be called from a user gesture. */
  unlock(): void;
}

export type AnyCamera = Camera;
